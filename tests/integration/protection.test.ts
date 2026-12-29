import { loadPreferences } from "../../src/i18n/index.ts";
import {
  Locale,
  Events,
  InteractionType,
  PermissionFlagsBits as P,
  PermissionsBitField,
} from "discord.js";
import { it, expect, vi } from "vitest";
import { defaults, type Protection } from "../../src/discord/filters.ts";
import {
  fixture,
  guildId,
  actorId,
  roleId,
  channelId,
  other,
  admin,
  none,
} from "./automation-fixture.ts";

const flush = () => new Promise((resolve) => setImmediate(resolve));
function setup(
  changes: Partial<Protection> = {},
  content = true,
  destination: string | null = channelId,
) {
  const protection: Protection = {
    ...defaults(),
    mode: "simulate",
    filters: ["words"],
    words: ["segredo"],
    ...changes,
  };
  const f = fixture({ protection });
  Object.assign(f.services, { messageContent: content });
  f.read.mockResolvedValue({ revision: 7, automation: { protection }, logChannelId: destination });
  const channel = {
    id: other,
    parentId: "category",
    isDMBased: () => false,
    isThread: () => false,
    permissionsFor: vi.fn(() => none),
    messages: { cache: new Map<string, unknown>() },
  };
  const message = {
    id: "m",
    guild: f.guild,
    channel,
    channelId: other,
    author: f.member.user,
    member: f.member,
    createdTimestamp: Date.now(),
    editedTimestamp: null,
    content: "segredo reservado",
    mentions: { users: new Map<string, unknown>(), roles: new Map<string, unknown>() },
    deletable: true,
    delete: vi.fn(),
  };
  const send = (extra: Record<string, unknown> = {}) =>
    f.emitter.emit(Events.MessageCreate, { ...message, ...extra });
  return { ...f, message, send, protection };
}
function form(values: Record<string, string>) {
  return {
    type: InteractionType.ModalSubmit,
    isFromMessage: () => true,
    fields: { getTextInputValue: (key: string) => values[key] ?? "" },
  };
}
it("simula sem excluir, sem guardar texto e limita avisos repetidos", async () => {
  const f = setup();
  f.send();
  f.send();
  f.send({ id: "outro" });
  await flush();
  expect(f.message.delete).not.toHaveBeenCalled();
  expect(f.audit.insert).toHaveBeenCalledTimes(2);
  expect(f.channel.send).toHaveBeenCalledOnce();
  expect(f.audit.insert.mock.calls[0]![0]).toMatchObject({
    guildId,
    action: "automod",
    targetId: actorId,
  });
  const records = JSON.stringify([f.audit.insert.mock.calls, f.channel.send.mock.calls]);
  expect(records).toContain("Simulation");
  expect(records).not.toContain("segredo");
  expect(records).not.toContain("reservado");
});
it("exclui uma vez com várias regras e permite localizar a ação no histórico", async () => {
  const f = setup({ mode: "delete", filters: ["invite", "links", "words"] });
  f.send({ content: "segredo https://discord.gg/abc" });
  await flush();
  expect(f.message.delete).toHaveBeenCalledOnce();
  const record = f.audit.insert.mock.calls[0]![0];
  expect(record.body).toContain("Discord invites");
  expect(record.body).toContain("All links");
  expect(record.body).toContain("removed by Fernn");
  expect(record.body).not.toContain("discord.gg");
});
it.each([
  "off",
  "role",
  "user",
  "channel",
  "category",
  "admin",
  "staff",
  "owner",
  "bot",
  "webhook",
  "dm",
  "system",
  "partial",
  "pinned",
  "old",
  "newer",
  "logs",
  "noContent",
  "missing",
] as const)("ignora mensagens protegidas (%s)", async (kind) => {
  const f = setup({ mode: "delete" }, kind !== "noContent");
  const { message: m, protection: p } = f;
  const extra: Record<string, unknown> = {};
  switch (kind) {
    case "off":
      p.mode = "off";
      break;
    case "role":
      p.roles = [roleId];
      f.roles.cache.set(roleId, f.role);
      break;
    case "user":
      p.users = [actorId];
      break;
    case "channel":
      p.channels = [other];
      break;
    case "category":
      p.channels = ["category"];
      break;
    case "admin":
      m.channel.permissionsFor.mockReturnValue(admin);
      break;
    case "staff":
      m.channel.permissionsFor.mockReturnValue(new PermissionsBitField(P.ManageMessages));
      break;
    case "owner":
      f.guild.ownerId = actorId;
      break;
    case "bot":
      m.author.bot = true;
      break;
    case "webhook":
      extra.webhookId = "w";
      break;
    case "dm":
      extra.guild = null;
      break;
    case "system":
      extra.system = true;
      break;
    case "partial":
      extra.partial = true;
      break;
    case "pinned":
      extra.pinned = true;
      break;
    case "old":
      extra.createdTimestamp = Date.now() - 61000;
      break;
    case "newer":
      m.channel.messages.cache.set("m", { editedTimestamp: Date.now() });
      break;
    case "logs":
      extra.channelId = channelId;
      break;
    case "missing":
      extra.member = null;
      break;
  }
  f.send(extra);
  await flush();
  expect(m.delete).not.toHaveBeenCalled();
  expect(f.audit.insert).not.toHaveBeenCalled();
  expect(f.log).not.toHaveBeenCalledWith("event.failed", expect.anything());
});
it("avalia edições recentes sem somar flood", async () => {
  const f = setup({ mode: "delete", filters: ["words", "flood"] });
  f.send({ content: "ok" });
  f.emitter.emit(
    Events.MessageUpdate,
    { ...f.message, content: "ok" },
    { ...f.message, editedTimestamp: Date.now() + 10 },
  );
  await flush();
  expect(f.message.delete).toHaveBeenCalledOnce();
});
it.each([false, true])(
  "relata falha e evita expor dados ao perder permissão (%s)",
  async (deletable) => {
    const f = setup({ mode: "delete" });
    f.message.delete.mockRejectedValue(Error("privado"));
    f.send({ deletable });
    await flush();
    expect(f.audit.insert.mock.calls[0]![0].body).toContain("Could not remove");
    expect(JSON.stringify(f.log.mock.calls)).not.toContain("privado");
    expect(f.message.delete).toHaveBeenCalledTimes(deletable ? 1 : 0);
  },
);
it("conta menções distintas e flood sem ler texto", async () => {
  const f = setup(
    { filters: ["mentions", "flood"], limits: { ...defaults().limits, mentions: 1, flood: 3 } },
    false,
  );
  f.message.mentions.users.set(actorId, true);
  f.message.mentions.roles.set(roleId, true);
  f.send();
  await flush();
  expect(f.audit.insert.mock.calls[0]![0].body).toContain("Unique mentions");
  f.message.mentions.roles.clear();
  f.send({ id: "2" });
  f.send({ id: "3" });
  await flush();
  expect(f.audit.insert).toHaveBeenCalledTimes(2);
  expect(f.audit.insert.mock.calls[1]![0].body).toContain("Messages in 10 s");
});
it("não envia alertas para canal público", async () => {
  const f = setup();
  f.channel.permissionsFor.mockReturnValue(admin);
  f.send();
  await flush();
  expect(f.channel.send).not.toHaveBeenCalled();
});
it("salva o modo simulado, listas, limites e exceções só após confirmar", async () => {
  const f = setup({ mode: "off", filters: [] });
  const events = await f.section("protection");
  const mode = await f.act(events, "nav-mode", ["simulate"]);
  expect(mode.text).toContain("pelo menos um filtro");
  const filters = await f.act(mode.update, "nav-filters", ["domains", "words", "flood"]);
  expect(filters.text).toContain("Preencha as listas");
  const lists = await f.act(filters.update, "nav-lists");
  const modal = await f.act(lists.update, "edit");
  const invalid = await f.act(modal.showModal, "submit", [], form({ domains: "https://x.com" }));
  expect(invalid.reply).toHaveBeenCalledOnce();
  const updated = await f.act(
    modal.showModal,
    "submit",
    [],
    form({ words: "PÃO\nPao", domains: "Site.com" }),
  );
  const limits = await f.act(updated.update, "nav-limits");
  const fields = await f.act(limits.update, "edit");
  const values = { flood: "4", repeat: "5", mentions: "2", caps: "80", emoji: "12" };
  expect(
    (await f.act(fields.showModal, "submit", [], form({ ...values, flood: "1" }))).reply,
  ).toHaveBeenCalledOnce();
  const edited = await f.act(fields.showModal, "submit", [], form(values));
  const exceptions = await f.act(edited.update, "nav-exceptions");
  const users = await f.act(exceptions.update, "nav-person", [actorId]);
  const roles = await f.act(users.update, "nav-roles", [roleId]);
  const channels = await f.act(roles.update, "nav-channel", [channelId]);
  const back = await f.act(channels.update, "nav-back");
  expect(back.text).toContain(actorId);
  expect(f.save).not.toHaveBeenCalled();
  await f.act(back.update, "confirm");
  expect(f.save).toHaveBeenCalledWith(guildId, 7, {
    protection: {
      mode: "simulate",
      filters: ["domains", "words", "flood"],
      words: ["pao"],
      domains: ["site.com"],
      limits: { flood: 4, repeat: 5, mentions: 2, caps: 80, emoji: 12 },
      users: [actorId],
      roles: [roleId],
      channels: [channelId],
    },
  });
});
it("testa exemplos sem publicar, gravar ou repetir o conteúdo", async () => {
  const f = setup({ mode: "off", filters: ["repeat", "words"] });
  const page = await f.act(await f.section("protection"), "nav-test");
  const modal = await f.act(page.update, "edit");
  const report = await f.act(
    modal.showModal,
    "submit",
    [],
    form({ sample: "ok\nok\nok\nsegredo" }),
  );
  expect(report.text).toContain("Mensagens iguais");
  expect(report.text).toContain("**3** · Mensagens iguais");
  expect(report.text).toContain("**4** · Palavras");
  expect(report.text).not.toContain("segredo");
  expect(f.save).not.toHaveBeenCalled();
  expect(f.channel.send).not.toHaveBeenCalled();
});
it("bloqueia configuração incompleta e não permite forjar filtros", async () => {
  const f = setup({ mode: "off", filters: ["flood"] }, false, null);
  const page = await f.section("protection");
  expect((await f.act(page, "nav-filters", ["constructor"])).reply).toHaveBeenCalledOnce();
  const mode = await f.act(page, "nav-mode", ["simulate"]);
  expect(mode.text).toContain("canal privado");
  expect(mode.text).not.toContain(":confirm");
  const missing = await f.act(mode.update, "nav-filters", ["emoji"]);
  expect(missing.text).toContain("Message Content");
  expect(missing.text).not.toContain(":confirm");
});
it("revalida permissão antes de habilitar exclusão", async () => {
  const f = setup();
  const choice = await f.act(await f.section("protection"), "nav-mode", ["delete"]);
  expect(choice.text).toContain("irreversível");
  await f.act(choice.update, "confirm", [], {
    memberPermissions: new PermissionsBitField(P.ManageGuild),
  });
  expect(f.save).not.toHaveBeenCalled();
});
it("não sobrescreve uma mudança simultânea", async () => {
  const f = setup();
  f.save.mockResolvedValue(false);
  const choice = await f.act(await f.section("protection"), "nav-mode", ["off"]);
  const saved = await f.act(choice.update, "confirm");
  expect(saved.text).toContain("Alguém");
});

it("considera o horário de criação ao receber mensagens atrasadas em lote", async () => {
  const f = setup({ filters: ["flood"], limits: { ...defaults().limits, flood: 3 } });
  const now = Date.now();
  for (let i = 0; i < 3; i++) f.send({ id: String(i), createdTimestamp: now - 30000 + i * 11000 });
  await flush();
  expect(f.audit.insert).not.toHaveBeenCalled();
});
it("descarta o alerta se o canal foi desativado durante a exclusão", async () => {
  const f = setup({ mode: "delete" });
  f.message.delete.mockImplementation(async () => {
    f.read.mockResolvedValue({ revision: 8, automation: {}, logChannelId: null });
  });
  f.send();
  await flush();
  expect(f.message.delete).toHaveBeenCalledOnce();
  expect(f.channel.send).not.toHaveBeenCalled();
});
it("respeita a categoria acima do canal de uma thread", async () => {
  const f = setup({ channels: ["parent"] });
  f.send({
    channel: { ...f.message.channel, isThread: () => true, parent: { parentId: "parent" } },
  });
  await flush();
  expect(f.audit.insert).not.toHaveBeenCalled();
});

it.each([
  [Locale.PortugueseBR, "Mensagens em 10 s"],
  [Locale.EnglishUS, "Messages in 10 s"],
  [Locale.SpanishES, "Mensajes en 10 s"],
] as const)("confere o painel e o limite máximo de flood em %s", async (lng, name) => {
  loadPreferences({ users: new Map([[actorId, lng]]), guilds: new Map() });
  try {
    const f = setup({ filters: ["flood"], limits: { ...defaults().limits, flood: 20 } });
    const limits = await f.act(await f.section("protection"), "nav-limits");
    const edit = await f.act(limits.update, "edit");
    expect(JSON.stringify(edit.showModal.mock.calls)).toContain(name);
    const main = await f.act(limits.update, "nav-back");
    const page = await f.act(main.update, "nav-test");
    const modal = await f.act(page.update, "edit");
    const report = await f.act(
      modal.showModal,
      "submit",
      [],
      form({ sample: Array.from({ length: 20 }, (_, i) => String(i)).join("\n") }),
    );
    expect(report.text).toContain("**" + name + "** · 20");
  } finally {
    loadPreferences({ users: new Map(), guilds: new Map() });
  }
});
