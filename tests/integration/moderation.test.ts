import type { RaidStore } from "../../src/database/raids.ts";
import {
  ChannelType,
  Collection,
  DiscordAPIError,
  MessageFlags,
  PermissionFlagsBits as P,
  PermissionsBitField,
} from "discord.js";
import { expect, it, vi } from "vitest";
import { createRegistry } from "../../src/commands/registry.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import { definitions, names, type Command } from "../../src/commands/moderation-data.ts";
import type { Case, ModerationStore } from "../../src/database/moderation.ts";
import { request, click, control } from "../request.ts";

const guildId = "111111111111111111",
  actorId = "222222222222222222",
  targetId = "333333333333333333",
  botId = "444444444444444444",
  channelId = "555555555555555555",
  id = "666666666666666666";
const admin = new PermissionsBitField(P.Administrator),
  empty = new PermissionsBitField();
function member(id: string, rank: number) {
  return {
    id,
    guild: { id: guildId },
    roles: { highest: { rank, comparePositionTo: (role: { rank: number }) => rank - role.rank } },
    permissions: empty,
    ban: vi.fn(),
    kick: vi.fn(),
    setNickname: vi.fn(),
    timeout: vi.fn(),
  };
}
const row: Case = {
  operationId: null,
  notificationFailed: null,
  requestedMinutes: null,
  expiresAt: null,
  id,
  guildId,
  moderatorId: actorId,
  targetId,
  action: "warn",
  reason: "motivo",
  status: "done",
  detail: null,
  seconds: null,
  reversedBy: null,
  createdAt: new Date(),
};
function fixture(enabled = true, raids?: RaidStore) {
  const target = member(targetId, 1),
    actor = member(actorId, 4),
    bot = member(botId, 3);
  const permissions = { allow: empty, deny: empty };
  const messages = new Collection([
    ["a", { id: "a", pinned: false, bulkDeletable: true }],
    ["b", { id: "b", pinned: true, bulkDeletable: true }],
    ["c", { id: "c", pinned: false, bulkDeletable: false }],
  ]);
  const everyone = { id: guildId };
  const channel = {
    id: channelId,
    type: ChannelType.GuildText,
    send: vi.fn(),
    permissionsFor: vi.fn((target: unknown) => (target === everyone ? empty : admin)),
    permissionOverwrites: { cache: new Map([[guildId, permissions]]), edit: vi.fn() },
    messages: { fetch: vi.fn().mockResolvedValue(messages), delete: vi.fn() },
    bulkDelete: vi.fn(),
    setRateLimitPerUser: vi.fn(),
  };
  const guild = {
    id: guildId,
    roles: { everyone },
    name: "Fernn",
    ownerId: "777777777777777777",
    bans: { remove: vi.fn() },
    members: {
      me: bot,
      fetch: vi.fn().mockResolvedValue(target),
      fetchMe: vi.fn().mockResolvedValue(bot),
    },
    channels: { cache: new Map([[channelId, channel]]) },
  };
  const store = {
    begin: vi.fn().mockResolvedValue(true),
    finish: vi.fn<ModerationStore["finish"]>().mockImplementation(async (entry, status) => ({
      ...row,
      ...entry,
      status,
      detail: entry.action === "clearwarnings" ? "1" : entry.detail,
    })),
    history: vi.fn().mockResolvedValue([]),
    locked: vi.fn().mockResolvedValue(undefined),
    logChannel: vi.fn().mockResolvedValue(null),
    setLogChannel: vi.fn().mockResolvedValue(true),
  };
  const log = vi.fn();
  const { registered, routes } = createRegistry(
    log,
    new Map(),
    enabled ? { moderation: store, ...(raids ? { raids } : {}) } : {},
  );
  const dispatch = dispatcher(log, registered, routes);
  const send = vi.fn();
  const context = {
    user: { id: actorId },
    guild,
    guildId,
    channel,
    channelId,
    member: actor,
    client: { user: { id: botId }, users: { send } },
    appPermissions: admin,
    memberPermissions: admin,
  };
  async function start(
    commandName: Command | "settings",
    values: Record<string, unknown> = {},
    changes: Record<string, unknown> = {},
  ) {
    const options: Record<string, unknown> = {
      reason: "teste @everyone",
      minutes: 15,
      seconds: 10,
      amount: 3,
      "user-id": targetId,
      user: target,
      ...values,
    };
    const get = (name: string) => options[name] ?? null;
    const origin = request({
      ...context,
      id,
      commandName,
      deferReply: vi.fn(),
      options: {
        getSubcommandGroup: () => null,
        getSubcommand: () => null,
        getUser: get,
        getString: get,
        getInteger: get,
        getBoolean: get,
        getChannel: get,
      },
      ...changes,
    });
    origin.reply.mockResolvedValue({ resource: { message: { id: "m" } } });
    await dispatch(origin.input);
    async function confirm(changes: Record<string, unknown> = {}, action = "confirm") {
      const button = click(control(origin.reply, action), {
        id: commandName + "-button",
        ...context,
        ...changes,
        deferUpdate: vi.fn(() => {
          Object.assign(button.input, { deferred: true });
        }),
      });
      await dispatch(button.input);
      return JSON.stringify([
        button.editReply.mock.calls,
        button.reply.mock.calls,
        button.update.mock.calls,
      ]);
    }
    return {
      confirm,
      origin,
      text: JSON.stringify([origin.reply.mock.calls, origin.editReply.mock.calls]),
    };
  }
  return { channel, permissions, target, guild, store, send, start, log };
}

it.each(names)("restringe /%s no registro e no servidor", async (name) => {
  const { start, store } = fixture();
  expect(definitions[name].data.toJSON().default_member_permissions).toBe(
    String(definitions[name].access.memberPermissions),
  );
  const { text } = await start(name, {}, { memberPermissions: empty });
  expect(text).toContain("permiss");
  expect(store.history).not.toHaveBeenCalled();
  expect(store.begin).not.toHaveBeenCalled();
});
it.each([
  "ban",
  "kick",
  "timeout",
  "untimeout",
  "nickname",
  "warn",
  "clearwarnings",
  "unban",
] as const)("confirma /%s uma única vez e registra o moderador", async (name) => {
  const { start, target, store, guild, send, channel } = fixture();
  store.logChannel.mockResolvedValue(channelId);
  const { confirm, origin, text } = await start(name, { name: "João" });
  expect(origin.reply).toHaveBeenCalledWith(
    expect.objectContaining({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2 }),
  );
  expect(text).not.toContain("@everyone");
  expect(store.begin).not.toHaveBeenCalled();
  expect(await confirm()).toContain("Ação concluída");
  await confirm();
  expect(store.begin).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ action: name, guildId, moderatorId: actorId, targetId, id }),
  );
  expect(store.finish).toHaveBeenCalledExactlyOnceWith(expect.anything(), "done", expect.any(Date));
  expect(store.finish).toHaveBeenCalledBefore(send);
  expect(send).toHaveBeenCalledExactlyOnceWith(
    targetId,
    expect.objectContaining({ allowedMentions: { parse: [] } }),
  );
  expect(channel.send).toHaveBeenCalledOnce();
  if (name === "ban") {
    expect(target.ban).toHaveBeenCalledExactlyOnceWith({
      reason: `[${id} · ${actorId}] teste @everyone`,
    });
    expect(store.begin).toHaveBeenCalledBefore(target.ban);
  }
  if (name === "kick") expect(target.kick).toHaveBeenCalledOnce();
  if (name === "timeout" || name === "untimeout")
    expect(target.timeout).toHaveBeenCalledWith(
      name === "timeout" ? 900000 : null,
      expect.any(String),
    );
  if (name === "nickname")
    expect(target.setNickname).toHaveBeenCalledWith("João", expect.any(String));
  if (name === "unban")
    expect(guild.bans.remove).toHaveBeenCalledWith(targetId, expect.any(String));
});

it("restaura apelido e permite revogar uma advertência específica", async () => {
  const { target, start, store } = fixture();
  await (await start("nickname")).confirm();
  expect(target.setNickname).toHaveBeenCalledWith(null, expect.any(String));
  await (await start("clearwarnings", { case: botId })).confirm();
  expect(store.begin).toHaveBeenLastCalledWith(expect.objectContaining({ detail: botId }));
});
it.each(["cancel", "permission", "app", "hierarchy", "owner", "database", "duplicate"])(
  "bloqueia banimento antes de executar (%s)",
  async (mode) => {
    const { start, target, guild, store } = fixture();
    const { confirm } = await start("ban");
    if (mode === "hierarchy") target.roles.highest.rank = 9;
    if (mode === "owner") guild.ownerId = targetId;
    if (mode === "database") store.begin.mockRejectedValue(Error("offline"));
    if (mode === "duplicate") store.begin.mockResolvedValue(false);
    await confirm(
      mode === "permission"
        ? { memberPermissions: empty }
        : mode === "app"
          ? { appPermissions: empty }
          : {},
      mode === "cancel" ? "cancel" : "confirm",
    );
    expect(target.ban).not.toHaveBeenCalled();
    expect(store.finish).not.toHaveBeenCalled();
  },
);

it.each([
  ["timeout", { minutes: 40321 }],
  ["slowmode", { seconds: -1 }],
  ["clear", { amount: 101 }],
  ["unban", { "user-id": "bad" }],
  ["kick", { reason: " " }],
  ["nickname", { name: "  " }],
  ["clearwarnings", { case: "invalid" }],
] as const)("valida as opções de /%s", async (name, args) => {
  expect((await fixture().start(name, args)).text).toContain("Confira o alvo");
});
it("não tenta moderar sem banco", async () => {
  expect((await fixture(false).start("kick")).text).toContain("indisponíveis");
});

it("limpa apenas mensagens elegíveis anteriores à solicitação", async () => {
  const { start, channel, store, send } = fixture();
  await (await start("clear")).confirm();
  expect(channel.messages.fetch).toHaveBeenCalledWith({ limit: 3, before: id, cache: false });
  expect(channel.messages.delete).toHaveBeenCalledWith("a");
  expect(store.finish).toHaveBeenCalledWith(
    expect.objectContaining({ detail: "1" }),
    "done",
    expect.anything(),
  );
  expect(send).not.toHaveBeenCalled();
});
it("desliga o modo lento e rejeita canais de voz", async () => {
  const { start, channel } = fixture();
  await (await start("slowmode", { seconds: 0 })).confirm();
  expect(channel.setRateLimitPerUser).toHaveBeenCalledWith(0, expect.anything());
  Object.assign(channel, { type: ChannelType.GuildVoice });
  expect(await (await start("lock")).confirm()).toContain("canal de texto");
});
it.each([true, false])("preserva a permissão de envio inicial (%s)", async (allow) => {
  const { permissions, start, channel, store } = fixture();
  if (allow) permissions.allow = new PermissionsBitField(P.SendMessages);
  await (await start("lock")).confirm();
  expect(channel.permissionOverwrites.edit).toHaveBeenCalledWith(
    guildId,
    { SendMessages: false },
    expect.anything(),
  );
  const detail = allow ? "allow" : "inherit";
  expect(store.begin).toHaveBeenCalledWith(expect.objectContaining({ detail }));
  permissions.deny = new PermissionsBitField(P.SendMessages);
  store.locked.mockResolvedValue({ ...row, detail });
  await (await start("unlock")).confirm();
  expect(channel.permissionOverwrites.edit).toHaveBeenLastCalledWith(
    guildId,
    { SendMessages: allow ? true : null },
    expect.anything(),
  );
});
it("não substitui nem desfaz bloqueios alheios", async () => {
  const { permissions, start, channel } = fixture();
  permissions.deny = new PermissionsBitField(P.SendMessages);
  for (const action of ["lock", "unlock"] as const)
    expect(await (await start(action)).confirm()).toContain("segurança");
  expect(channel.permissionOverwrites.edit).not.toHaveBeenCalled();
});

it("separa o resultado de uma ação da entrega da DM e do registro", async () => {
  const { store, start, send, channel } = fixture();
  store.logChannel.mockResolvedValue(channelId);
  channel.send.mockRejectedValue(new Error());
  send.mockRejectedValue(new Error());
  const result = await (await start("warn")).confirm();
  expect(result).toContain("notificação privada");
  expect(result).toContain("enviar o registro");
  expect(store.finish).toHaveBeenCalledOnce();
});
it.each(["unknown", "failed"] as const)(
  "registra erro da API como %s sem notificar o alvo",
  async (status) => {
    const { start, store, target, send } = fixture();
    target.kick.mockRejectedValue(
      status === "failed"
        ? Object.assign(Object.create(DiscordAPIError.prototype) as Error, { status: 403 })
        : new Error("socket"),
    );
    const result = await (await start("kick")).confirm();
    expect(result).not.toContain("Ação concluída");
    expect(store.finish).toHaveBeenCalledWith(expect.anything(), status, expect.anything());
    expect(send).not.toHaveBeenCalled();
  },
);

it("filtra por servidor e pagina as consultas", async () => {
  const { start, store } = fixture();
  expect((await start("warnings")).text).toContain("Nenhum registro");
  expect(store.history).toHaveBeenCalledWith(guildId, targetId, 1, true);
  store.history.mockResolvedValue([
    row,
    { ...row, reversedBy: "123" },
    { ...row, status: "pending" },
    { ...row, status: "unknown" },
    row,
  ]);
  const { text } = await start("history", { page: 2, user: null });
  expect(store.history).toHaveBeenLastCalledWith(guildId, null, 2, false);
  expect(text).toContain("página 3");
  expect(text).toContain("substituída por 123");
  expect(text).toContain("Aguardando confirmação");
});
it.each(["enable", "disable", "denied", "permissions", "both"])(
  "configura o canal de registros com confirmação (%s)",
  async (mode) => {
    const { start, store, channel } = fixture();
    if (mode === "denied") channel.permissionsFor.mockReturnValue(empty);
    const { confirm, text } = await start("settings", {
      logs: mode === "disable" ? null : channel,
      "disable-logs": mode === "disable" || mode === "both",
    });
    if (mode === "both") expect(text).toContain("Confira o alvo");
    else await confirm(mode === "permissions" ? { memberPermissions: empty } : {});
    if (mode === "enable" || mode === "disable")
      expect(store.setLogChannel).toHaveBeenCalledWith(
        guildId,
        mode === "enable" ? channelId : null,
      );
    else expect(store.setLogChannel).not.toHaveBeenCalled();
  },
);

it("serializa a moderação por alvo mesmo entre comandos diferentes", async () => {
  const { start, store } = fixture();
  const pending = Promise.withResolvers<boolean>();
  store.begin.mockReturnValueOnce(pending.promise);
  const kick = (await start("kick")).confirm();
  await vi.waitFor(() => expect(store.begin).toHaveBeenCalledOnce());
  expect(await (await start("ban")).confirm()).toContain("em andamento");
  pending.resolve(true);
  await kick;
  expect(store.finish).toHaveBeenCalledOnce();
});

it("usa exclusão em lote quando há mais de uma mensagem elegível", async () => {
  const { start, channel } = fixture();
  channel.messages.fetch.mockResolvedValue(
    new Collection(["a", "b"].map((key) => [key, { id: key, pinned: false, bulkDeletable: true }])),
  );
  channel.bulkDelete.mockResolvedValue({ size: 2 });
  const result = await (await start("clear")).confirm();
  expect(channel.bulkDelete).toHaveBeenCalledWith(["a", "b"], true);
  expect(result).toContain("Mensagens apagadas · 2");
});
it("avisa quando o Discord conclui mas o histórico não confirma a gravação", async () => {
  const { start, target, store, send } = fixture();
  store.finish.mockRejectedValue(Error("db"));
  const { confirm } = await start("kick");
  expect(await confirm()).toContain("Resultado incerto");
  await confirm();
  expect(target.kick).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
});

it("interrompe a execução se o servidor da confirmação divergir", async () => {
  const { start, guild, store } = fixture();
  const { confirm } = await start("warn");
  await confirm({ guild: { ...guild, id: targetId } });
  expect(store.begin).not.toHaveBeenCalled();
});
it("avisa se o canal configurado sumiu e não envia os motivos para outro canal", async () => {
  const { start, store, channel } = fixture();
  store.logChannel.mockResolvedValue("outro");
  const result = await (await start("warn")).confirm();
  expect(result).toContain("enviar o registro");
  expect(channel.send).not.toHaveBeenCalled();
});
it("não confirma a configuração dos registros quando o servidor não existe no banco", async () => {
  const { start, store, channel } = fixture();
  store.setLogChannel.mockResolvedValue(false);
  expect(await (await start("settings", { logs: channel })).confirm()).toContain("indisponíveis");
});

it.each(["lock", "unlock"] as const)(
  "não concorre com o bloqueio da emergência em %s",
  async (action) => {
    const raids = {
      get: vi.fn().mockResolvedValue({ locks: [{ channel: channelId }] }),
      open: vi.fn(),
      close: vi.fn(),
      save: vi.fn(),
      due: vi.fn(),
    };
    const { start, store, channel } = fixture(true, raids);
    expect(await (await start(action)).confirm()).toContain("Emergência em andamento");
    expect(store.begin).not.toHaveBeenCalled();
    expect(channel.permissionOverwrites.edit).not.toHaveBeenCalled();
  },
);
