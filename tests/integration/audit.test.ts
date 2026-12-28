import {
  AuditLogEvent as A,
  Events,
  InteractionType,
  MessageFlags,
  PermissionsBitField,
  PermissionFlagsBits as P,
} from "discord.js";
import { afterEach, expect, it, vi } from "vitest";
import { eventGroups } from "../../src/database/automation.ts";
import { request } from "../request.ts";
import { fixture, actorId, admin, channelId, guildId, none, other } from "./automation-fixture.ts";

const tick = () => new Promise((resolve) => setImmediate(resolve));
afterEach(() => {
  vi.useRealTimers();
});
function setup() {
  const f = fixture({ events: { channel: channelId, groups: [...eventGroups] } });
  f.services.moderation.logChannel.mockResolvedValue(channelId);
  const entry = {
    id: "entry",
    targetId: actorId,
    executorId: other,
    executor: f.member,
    createdTimestamp: Date.now(),
    changes: [],
    extra: null,
    reason: "@everyone **spam**",
  };
  const emit = (action: A, fields: Record<string, unknown> = {}) =>
    f.emitter.emit(Events.GuildAuditLogEntryCreate, { ...entry, action, ...fields }, f.guild);
  return { ...f, emit, entry };
}
it.each([
  [A.MemberKick, "kick"],
  [A.MemberBanAdd, "ban"],
  [A.MemberBanRemove, "unban"],
  [A.MessageBulkDelete, "clear"],
] as const)("registra ação externa %s uma vez e neutraliza menções", async (action, name) => {
  const f = setup();
  f.emit(action, { extra: { count: 23 } });
  await tick();
  expect(f.audit.insert).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      id: "discord:entry",
      action: name,
      guildId,
      targetId: actorId,
      actorId: other,
    }),
  );
  expect(f.channel.send).toHaveBeenCalledWith(
    expect.objectContaining({ flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } }),
  );
  const json = JSON.stringify(f.channel.send.mock.calls);
  expect(json).toContain("spam");
  expect(json).toContain(f.member.displayAvatarURL());
  expect(json).not.toContain("@everyone");
  f.audit.insert.mockResolvedValueOnce(false);
  f.emit(action);
  await tick();
  expect(f.channel.send).toHaveBeenCalledOnce();
});
it("distingue alterações de apelido, aplicação e revogação do castigo", async () => {
  const f = setup();
  const future = new Date(Date.now() + 60000).toISOString();
  const key = "communication_disabled_until";
  f.emit(A.MemberUpdate, { changes: [{ key, new: future }] });
  f.emit(A.MemberUpdate, { changes: [{ key, old: future }] });
  f.emit(A.MemberUpdate, { changes: [{ key: "nick", old: "Ana", new: "Bia" }] });
  f.emit(A.MemberUpdate, { changes: [{ key: "mute", new: true }] });
  await tick();
  expect(f.audit.insert.mock.calls.map(([row]) => row.action)).toEqual([
    "timeout",
    "untimeout",
    "nickname",
  ]);
  expect(JSON.stringify(f.channel.send.mock.calls)).toContain("Ana → Bia");
});
it("ignora o próprio bot, canais públicos e auditoria sem permissão", async () => {
  const f = setup();
  f.emit(A.MemberKick, { executorId: "bot" });
  f.guild.members.me.permissions = none;
  f.emit(A.MemberBanAdd);
  await tick();
  f.guild.members.me.permissions = admin;
  f.channel.permissionsFor.mockReturnValue(admin);
  f.emit(A.MemberBanRemove);
  await tick();
  expect(f.audit.insert).not.toHaveBeenCalled();
  expect(f.channel.send).not.toHaveBeenCalled();
});
it("revalida o acesso depois de gravar", async () => {
  const f = setup();
  f.audit.insert.mockImplementation(async () => {
    f.channel.permissionsFor.mockReturnValue(admin);
    return true;
  });
  f.emit(A.MemberKick);
  await tick();
  expect(f.audit.insert).toHaveBeenCalledOnce();
  expect(f.channel.send).not.toHaveBeenCalled();
});
it("preserva a segunda exclusão em lote mesmo se só a primeira receber auditoria", async () => {
  vi.useFakeTimers();
  const f = setup();
  for (const size of [10, 8])
    f.emitter.emit(Events.MessageBulkDelete, { size }, { id: other, guild: f.guild });
  f.emit(A.MessageBulkDelete, { targetId: other, extra: { count: 10 } });
  await vi.advanceTimersByTimeAsync(2100);
  expect(f.audit.insert.mock.calls.map(([row]) => row.group)).toEqual(["moderation", "messages"]);
  expect(f.channel.send).toHaveBeenCalledTimes(2);
});
it("trata saída, expulsão e erro da auditoria sem atribuir um motivo indevido", async () => {
  vi.useFakeTimers();
  const f = setup();
  f.guild.fetchAuditLogs
    .mockResolvedValueOnce({ entries: [{ ...f.entry, action: A.MemberKick }] })
    .mockRejectedValueOnce(Error());
  f.emitter.emit(Events.GuildMemberRemove, f.member);
  f.emit(A.MemberKick);
  await vi.advanceTimersByTimeAsync(4500);
  f.emitter.emit(Events.GuildMemberRemove, f.member);
  await vi.advanceTimersByTimeAsync(4500);
  f.emitter.emit(Events.GuildMemberRemove, f.member);
  await vi.advanceTimersByTimeAsync(4500);
  expect(f.audit.insert.mock.calls.map(([row]) => row.action)).toEqual([
    "kick",
    "unknown",
    "leave",
  ]);
});
it("registra alterações de perfil e de voz com destinos separados", async () => {
  const f = setup();
  const voice = { ...f.channel, id: other, send: vi.fn() };
  f.guild.channels.cache.set(other, voice);
  f.read.mockResolvedValue({
    automation: {
      events: { channel: channelId, groups: ["voice", "identity"], destinations: { voice: other } },
    },
  });
  f.guild.members.cache.set(actorId, f.member);
  f.emitter.emit(Events.GuildMemberUpdate, f.member, {
    ...f.member,
    avatar: "abcd",
    premiumSinceTimestamp: Date.now(),
  });
  const client = { guilds: { cache: new Map([[guildId, f.guild]]) } };
  f.emitter.emit(Events.UserUpdate, { username: "old" }, { ...f.member, username: "new", client });
  const state = {
    id: actorId,
    channelId: other,
    guild: f.guild,
    serverMute: false,
    serverDeaf: false,
  };
  f.emitter.emit(Events.VoiceStateUpdate, state, { ...state, serverMute: true, serverDeaf: true });
  await tick();
  expect(f.channel.send).toHaveBeenCalledTimes(3);
  expect(voice.send).toHaveBeenCalledTimes(2);
  expect(f.audit.insert.mock.calls.map(([row]) => row.action).sort()).toEqual([
    "avatar",
    "boost",
    "deaf",
    "name",
    "voiceMute",
  ]);
});
it("mostra mudanças de estrutura, permissões, emojis e figurinhas", async () => {
  const f = setup();
  const item = {
    ...f.role,
    guild: f.guild,
    isDMBased: () => false,
    permissionOverwrites: { cache: new Map() },
  };
  const permissions = new PermissionsBitField(P.SendMessages);
  const changed = {
    ...item,
    name: "Nova",
    permissions,
    permissionOverwrites: { cache: new Map([[actorId, { allow: permissions, deny: none }]]) },
  };
  f.emitter.emit(Events.ChannelUpdate, item, changed);
  f.emitter.emit(Events.GuildRoleUpdate, item, changed);
  f.emitter.emit(Events.GuildUpdate, { name: "F", banner: "b", icon: "i" }, f.guild);
  for (const event of [
    Events.GuildEmojiCreate,
    Events.GuildEmojiDelete,
    Events.GuildStickerCreate,
    Events.GuildStickerDelete,
  ])
    f.emitter.emit(event, item);
  for (const event of [Events.GuildEmojiUpdate, Events.GuildStickerUpdate])
    f.emitter.emit(event, item, changed);
  await tick();
  expect(f.channel.send).toHaveBeenCalledTimes(9);
  expect(JSON.stringify(f.channel.send.mock.calls)).toContain("+SendMessages");
});
it("migra o destino antigo sem sobrescrever os grupos não selecionados", async () => {
  const f = fixture({ events: { channel: channelId, groups: ["messages", "voice"] } });
  f.guild.channels.cache.set(other, { ...f.channel, id: other });
  const types = await f.act(await f.section("events"), "nav-types", ["voice"]);
  const chosen = await f.act(types.update, "nav-channel", [other]);
  expect(chosen.text).toContain(channelId);
  expect(chosen.text).toContain(other);
  await f.act(chosen.update, "confirm");
  expect(f.save).toHaveBeenCalledWith(guildId, 7, {
    events: {
      channel: other,
      groups: ["voice", "messages"],
      destinations: { messages: channelId, voice: other },
    },
  });
});
it("desativa somente os grupos selecionados", async () => {
  const f = fixture({ events: { channel: channelId, groups: ["messages", "voice"] } });
  const types = await f.act(await f.section("events"), "nav-types", ["voice"]);
  const off = await f.act(types.update, "nav-disable");
  await f.act(off.update, "confirm");
  expect(f.save).toHaveBeenCalledWith(guildId, 7, {
    events: { channel: channelId, groups: ["messages"] },
  });
});
it.each([true, false])("só expurga após salvar o prazo menor (%s)", async (saved) => {
  const f = fixture({ events: { channel: channelId, groups: ["messages"] } });
  f.save.mockResolvedValue(saved);
  const menu = await f.act(await f.section("events"), "nav-retention");
  const period = await f.act(menu.update, "nav-days", ["7"]);
  await f.act(period.update, "confirm");
  expect(f.save).toHaveBeenCalledWith(guildId, 7, {
    events: { channel: channelId, groups: ["messages"], retentionDays: 7 },
  });
  expect(f.audit.purge).toHaveBeenCalledTimes(saved ? 1 : 0);
  if (saved) expect(f.audit.purge).toHaveBeenCalledWith(guildId);
});

function command(action = "ban", memberPermissions = admin) {
  const f = fixture();
  const deferReply = vi.fn();
  const input = request({
    commandName: "audit",
    guild: f.guild,
    guildId,
    user: f.member.user,
    memberPermissions,
    deferReply,
    options: {
      getSubcommandGroup: () => null,
      getSubcommand: () => null,
      getInteger: (k: string) => (k === "days" ? 7 : 2),
      getUser: () => f.member.user,
      getString: () => action,
    },
  });
  return { ...f, ...input, deferReply };
}
it("consulta o servidor atual, mostra quatro itens e indica a próxima página em privado", async () => {
  const f = command();
  f.audit.search.mockResolvedValue(
    Array.from({ length: 5 }, (_, i) => ({
      action: "ban",
      createdAt: new Date(),
      body: "registro" + i + "x".repeat(1800),
    })),
  );
  await f.dispatch(f.input);
  expect(f.deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
  expect(f.audit.search).toHaveBeenCalledWith(guildId, {
    user: actorId,
    action: "ban",
    days: 7,
    page: 2,
  });
  const text = (f.editReply.mock.calls[0]![0] as { content: string }).content;
  expect(text).toContain("registro3");
  expect(text).not.toContain("registro4");
  expect(text).toContain("Próxima página");
  expect(text.length).toBeLessThanOrEqual(2000);
});
it.each([P.ViewAuditLog, P.ManageGuild])("recusa quem só possui %s", async (bit) => {
  const f = command("ban", new PermissionsBitField(bit));
  await f.dispatch(f.input);
  expect(f.reply).toHaveBeenCalledOnce();
  expect(f.audit.search).not.toHaveBeenCalled();
});
it("recusa filtros desconhecidos", async () => {
  const f = command("constructor");
  await f.dispatch(f.input);
  expect(f.editReply).toHaveBeenCalledOnce();
  expect(f.audit.search).not.toHaveBeenCalled();
});
it("sugere ações localizadas sem exigir acento", async () => {
  const f = fixture();
  const input = request({
    commandName: "audit",
    type: InteractionType.ApplicationCommandAutocomplete,
    guild: f.guild,
    guildId,
    memberPermissions: admin,
    options: {
      getSubcommandGroup: () => null,
      getSubcommand: () => null,
      getFocused: (full: boolean) => (full ? { name: "action" } : "exclusao"),
    },
  });
  await f.dispatch(input.input);
  expect(input.respond).toHaveBeenCalledWith(
    expect.arrayContaining([expect.objectContaining({ value: "clear" })]),
  );
});
