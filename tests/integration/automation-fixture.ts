import type { LogEntry } from "../../src/database/audit.ts";
import { voiceEvents } from "../../src/discord/voice.ts";
import { EventEmitter } from "node:events";
import {
  ChannelType,
  Collection,
  ComponentType as C,
  PermissionFlagsBits as P,
  PermissionsBitField,
  type Client,
} from "discord.js";
import { vi } from "vitest";
import { createRegistry } from "../../src/commands/registry.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import type { Automation } from "../../src/database/automation.ts";
import { automationEvents } from "../../src/discord/automation.ts";
import { eventManager } from "../../src/discord/events.ts";
import { request, control, click } from "../request.ts";
export const guildId = "111111111111111111",
  actorId = "222222222222222222",
  roleId = "333333333333333333",
  channelId = "444444444444444444",
  other = "555555555555555555";
export const admin = new PermissionsBitField(P.Administrator);
export const none = new PermissionsBitField();
export function fixture(automation: Automation = {}) {
  const read = vi.fn().mockResolvedValue({ automation, revision: 7, logChannelId: null });
  const banner = vi.fn();
  const grants = {
    add: vi.fn(),
    take: vi.fn().mockResolvedValue(true),
    forget: vi.fn(),
    clear: vi.fn(),
  };
  const save = vi.fn().mockResolvedValue(true);
  const setLogChannel = vi.fn().mockResolvedValue(true);
  const rooms = {
    get: vi.fn(),
    list: vi.fn().mockResolvedValue([]),
    add: vi.fn(),
    remove: vi.fn(),
    update: vi.fn().mockResolvedValue(true),
  };
  const audit = {
    insert: vi.fn<(row: LogEntry) => Promise<boolean>>().mockResolvedValue(true),
    purge: vi.fn(),
    search: vi.fn().mockResolvedValue([]),
  };
  const services = {
    audit,
    rooms,
    automation: { read, save, banner, grants, invalidate: vi.fn() },
    moderation: {
      setLogChannel,
      logChannel: vi.fn(),
      history: vi.fn(),
      begin: vi.fn(),
      finish: vi.fn(),
      locked: vi.fn(),
    },
  };
  const log = vi.fn();
  const { registered, routes } = createRegistry(log, new Map(), services);
  const dispatch = dispatcher(log, registered, routes);
  const everyone = { id: guildId };
  const role = { id: roleId, name: "Jogos", editable: true, managed: false, permissions: none };
  const second = { ...role, id: other, name: "Notícias" };
  const channel = {
    id: channelId,
    type: ChannelType.GuildText,
    name: "geral",
    messages: { fetch: vi.fn() },
    send: vi.fn(),
    permissionsFor: vi.fn((target: unknown) => (target === everyone ? none : admin)),
    permissionOverwrites: { cache: new Map() },
  };
  const emitter = new EventEmitter();
  const events = eventManager(emitter as Client, log);
  automationEvents(events, services, log);
  voiceEvents(events, services, log);
  const guild = {
    id: guildId,
    ownerId: "owner",
    name: "Fernn",
    client: { user: { id: "bot" } },
    memberCount: 1200,
    roles: {
      everyone,
      cache: new Map([
        [roleId, role],
        [other, second],
      ]),
    },
    emojis: {
      cache: new Collection<string, { name: string; available: boolean; toString: () => string }>(),
    },
    members: { fetch: vi.fn(), me: { permissions: admin }, cache: new Map<string, unknown>() },
    fetchAuditLogs: vi.fn().mockResolvedValue({ entries: new Map() }),
    channels: { cache: new Map([[channelId, channel]]) },
  };
  const roles = {
    cache: new Collection<string, typeof role>(),
    add: vi.fn(),
    remove: vi.fn(),
    highest: { comparePositionTo: vi.fn().mockReturnValue(1) },
  };
  const member = {
    id: actorId,
    displayAvatarURL: () => "https://cdn.discordapp.com/avatars/123/abc.png",
    user: { id: actorId, bot: false },
    guild,
    roles,
    permissions: admin,
    pending: false,
    nickname: null,
  };
  guild.members.fetch.mockResolvedValue(member);
  const context = {
    guildId,
    guild,
    member,
    memberPermissions: admin,
    user: member.user,
    channelId,
  };
  async function open(name = "settings") {
    const origin = request({
      ...context,
      commandName: name,
      deferReply: vi.fn(() => {
        Object.assign(origin.input, { deferred: true, ephemeral: true });
      }),
      options: {
        getSubcommandGroup: () => null,
        getSubcommand: () => null,
        getChannel: () => null,
        getBoolean: () => null,
      },
    });
    origin.editReply.mockResolvedValue({ id: "m" });
    await dispatch(origin.input);
    return origin.editReply;
  }
  async function act(
    previous: ReturnType<typeof request>["reply"],
    key: string,
    values: string[] = [],
    extra: Record<string, unknown> = {},
  ) {
    const componentType =
      key === "nav-person"
        ? C.UserSelect
        : key === "nav-channel"
          ? C.ChannelSelect
          : key === "nav-roles"
            ? C.RoleSelect
            : values.length
              ? C.StringSelect
              : C.Button;
    const action = click(control(previous, key), { ...context, componentType, values, ...extra });
    await dispatch(action.input);
    const text = JSON.stringify([
      action.update.mock.calls,
      action.reply.mock.calls,
      action.editReply.mock.calls,
    ]);
    return { ...action, text };
  }
  async function section(name: string) {
    return (await act(await open(), "nav-page", [name])).update;
  }
  return {
    section,
    services,
    dispatch,
    audit,
    rooms,
    open,
    act,
    read,
    save,
    banner,
    grants,
    setLogChannel,
    role,
    roles,
    channel,
    guild,
    member,
    emitter,
    log,
  };
}
