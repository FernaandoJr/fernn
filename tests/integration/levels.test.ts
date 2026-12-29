import sharp from "sharp";
import type { card } from "../../src/ui/components.ts";
import { ranking } from "../../src/ui/xp-image.ts";
import { EventEmitter } from "node:events";
import { it, vi, expect } from "vitest";
import {
  ChannelType,
  ComponentType,
  MessageFlags,
  Locale,
  type Message,
  Events,
  InteractionType,
  RESTJSONErrorCodes,
  PermissionFlagsBits as P,
  PermissionsBitField,
  type Client,
  type Guild,
  type GuildMember,
} from "discord.js";
import type { LevelRole, Profile, XpStore } from "../../src/database/xp.ts";
import type { Automation } from "../../src/database/automation.ts";
import { levelDefaults, threshold, levelOf, appearance } from "../../src/discord/levels.ts";
import { cleanRoles, syncLevel } from "../../src/discord/level-roles.ts";
import { voiceXp, startExperience, messageXp } from "../../src/discord/experience.ts";
import { defaults } from "../../src/discord/filters.ts";
import { request } from "../request.ts";
import { fixture, guildId, actorId, other, channelId, none, admin } from "./automation-fixture.ts";

const flush = () => new Promise((resolve) => setImmediate(resolve));
function profile(total = 250, userId = actorId): Profile {
  return {
    guildId,
    userId,
    total,
    day: 0,
    earned: 0,
    lastChat: null,
    lastVoice: null,
    grants: [],
    syncAt: new Date(),
  };
}
function setup(enabled = true) {
  const levels = { ...levelDefaults(), enabled };
  const automation: Automation = { levels };
  const f = fixture(automation);
  const snapshot = { automation, revision: 7, logChannelId: null };
  const rows = new Map<string, LevelRole>();
  const row = profile();
  const xp = {
    leaderboard: vi.fn<XpStore["leaderboard"]>().mockResolvedValue([]),
    history: vi.fn<XpStore["history"]>().mockResolvedValue([]),
    list: vi.fn<XpStore["list"]>(async () => [...rows.values()].sort((a, b) => a.level - b.level)),
    remember: vi.fn<XpStore["remember"]>(async (item) => {
      rows.set(item.roleId, item);
    }),
    forget: vi.fn<XpStore["forget"]>(async (_, id) => {
      rows.delete(id);
    }),
    get: vi.fn<XpStore["get"]>().mockResolvedValue(row),
    grants: vi.fn<XpStore["grants"]>(),
    credit: vi.fn<XpStore["credit"]>().mockResolvedValue({ ...row, levelUp: false }),
    finish: vi.fn<XpStore["finish"]>(),
    queue: vi.fn<XpStore["queue"]>(),
    due: vi.fn<XpStore["due"]>().mockResolvedValue([]),
    configure: vi.fn<XpStore["configure"]>().mockResolvedValue(true),
    rank: vi.fn<XpStore["rank"]>().mockResolvedValue(3),
  };
  const services = Object.assign(f.services, { xp, messageContent: true });
  const counts = new Map<string, number>();
  function role(level: number, position = level) {
    const id = String(100 + level);
    const style = appearance(levels, level);
    const item = {
      ...f.role,
      id,
      name: style.name,
      position,
      colors: { primaryColor: style.color },
      members: new Map(),
      edit: vi.fn(),
      delete: vi.fn(),
    };
    item.edit.mockImplementation((options: object) => Object.assign(item, options));
    f.guild.roles.cache.set(id, item);
    counts.set(id, 0);
    return item;
  }
  function tracked(level: number, position = level) {
    const item = role(level, position);
    rows.set(item.id, {
      guildId,
      roleId: item.id,
      level,
      name: item.name,
      color: item.colors.primaryColor,
    });
    return item;
  }
  const api = {
    fetchMemberCounts: vi.fn().mockResolvedValue(counts),
    create: vi.fn().mockImplementation(() => role(2)),
    setPositions: vi.fn(),
  };
  Object.assign(f.guild.roles, api);
  const guild = f.guild as unknown as Guild;
  const actor = f.member as unknown as GuildMember;
  const sync = (id = actorId) => syncLevel(guild, id, services, f.log);
  return {
    ...f,
    row,
    api,
    counts,
    sync,
    asGuild: guild,
    actor,
    tracked,
    roleAt: role,
    services,
    snapshot,
    xp,
    levels,
    automation,
  };
}

it("calcula a curva incremental e preserva os limites exatos", () => {
  expect([0, 1, 2, 5, 10, 100].map(threshold)).toEqual([0, 100, 250, 1000, 3250, 257500]);
  for (let i = 1; i <= 1000; i++) {
    expect(levelOf(threshold(i))).toBe(i);
    expect(levelOf(threshold(i) - 1)).toBe(i - 1);
  }
  const cfg = levelDefaults();
  expect(cfg.enabled).toBe(false);
  expect(new Set([1, 10, 25, 50, 75, 100].map((n) => appearance(cfg, n).color)).size).toBe(6);
  expect(appearance({ ...cfg, colors: false }, 100)).toEqual({ name: "Lv 100+", color: 0 });
});
it("cria uma vez sob demanda para dois membros simultâneos, sem permissões extras", async () => {
  const f = setup();
  await Promise.all([f.sync(), f.sync(other)]);
  expect(f.api.create).toHaveBeenCalledOnce();
  expect(f.api.create).toHaveBeenCalledWith(
    expect.objectContaining({ permissions: 0n, name: "Lv 2", hoist: false, mentionable: false }),
  );
  expect(f.roles.add).toHaveBeenCalledTimes(2);
  expect(f.xp.finish).toHaveBeenCalledWith(f.row, false);
  expect(f.roles.remove).not.toHaveBeenCalled();
});
it("substitui Lv 1 por Lv 2 e mantém cargos externos", async () => {
  const f = setup();
  const old = f.tracked(1, 3);
  const next = f.tracked(2, 1);
  f.row.grants = [old.id];
  f.roles.cache.set(old.id, old).set(other, f.role);
  expect(await f.sync()).toBe(true);
  expect(f.roles.add).toHaveBeenCalledWith(next.id, expect.any(String));
  expect(f.roles.add.mock.invocationCallOrder[0]).toBeLessThan(
    f.roles.remove.mock.invocationCallOrder[0]!,
  );
  expect(f.roles.remove).toHaveBeenCalledExactlyOnceWith(old.id, expect.any(String));
  expect(f.xp.grants).toHaveBeenLastCalledWith(f.row, [next.id]);
  expect(f.api.setPositions).toHaveBeenCalledWith([
    { role: old, position: 1 },
    { role: next, position: 3 },
  ]);
});
it("recupera uma troca incompleta sem repetir a atribuição", async () => {
  const f = setup();
  const old = f.tracked(1),
    next = f.tracked(2);
  f.row.grants = [old.id];
  f.roles.cache.set(old.id, old);
  f.roles.remove.mockRejectedValueOnce(Error("privado"));
  expect(await f.sync()).toBe(false);
  expect(f.xp.finish).toHaveBeenCalledWith(f.row, true);
  f.row.grants = [old.id, next.id];
  f.roles.cache.set(next.id, next);
  expect(await f.sync()).toBe(true);
  expect(f.roles.add).toHaveBeenCalledOnce();
  expect(f.xp.grants).toHaveBeenLastCalledWith(f.row, [next.id]);
});
it("preserva o cargo anterior se não puder adicionar o novo", async () => {
  const f = setup();
  const old = f.tracked(1);
  f.row.grants = [old.id];
  f.roles.cache.set(old.id, old);
  f.roles.add.mockRejectedValueOnce(Error());
  expect(await f.sync()).toBe(false);
  expect(f.roles.remove).not.toHaveBeenCalled();
});
it("desce para zero removendo apenas concessões conhecidas", async () => {
  const f = setup();
  const old = f.tracked(2);
  f.row.total = 0;
  f.row.grants = [old.id];
  f.roles.cache.set(old.id, old);
  await f.sync();
  expect(f.api.create).not.toHaveBeenCalled();
  expect(f.roles.remove).toHaveBeenCalledOnce();
  expect(f.xp.grants).toHaveBeenLastCalledWith(f.row, []);
});
it("aplica o teto sem perder experiência e atualiza o formato do cargo gerenciado", async () => {
  const f = setup();
  const item = f.tracked(2);
  f.levels.max = 2;
  f.levels.format = "【Lv {level}】";
  f.levels.colors = false;
  f.row.total = 999999;
  await f.sync();
  expect(item.edit).toHaveBeenCalledWith(
    expect.objectContaining({ name: "【Lv 2+】", colors: { primaryColor: 0 } }),
  );
  expect(f.api.create).not.toHaveBeenCalled();
  expect(f.roles.add).toHaveBeenCalledOnce();
});
it.each([
  "limit",
  "duplicate",
  "renamed",
  "managed",
  "permission",
  "extra",
  "overwrite",
  "selectable",
  "reaction",
  "hierarchy",
] as const)("suspende a atribuição insegura · %s", async (kind) => {
  const f = setup();
  if (kind === "limit") for (let i = 0; i < 245; i++) f.guild.roles.cache.set(String(i), f.role);
  else if (kind === "duplicate") f.roleAt(2);
  else {
    const item = f.tracked(2);
    if (kind === "renamed") item.name = "staff";
    if (kind === "permission") f.guild.members.me.permissions = none;
    if (kind === "extra") item.permissions = admin;
    if (kind === "managed") item.managed = true;
    if (kind === "overwrite") f.channel.permissionOverwrites.cache.set(item.id, {});
    if (kind === "selectable") f.automation.selectable = [item.id];
    if (kind === "reaction")
      f.automation.reactions = [
        {
          channel: channelId,
          message: other,
          managed: true,
          title: "",
          pairs: [{ role: item.id, emoji: "⭐" }],
        },
      ];
    if (kind === "hierarchy") item.editable = false;
  }
  expect(await f.sync()).toBe(false);
  expect(f.roles.add).not.toHaveBeenCalled();
  expect(f.api.create).not.toHaveBeenCalled();
  expect(f.xp.finish).toHaveBeenCalledWith(f.row, true);
});
it("só apaga cargos vazios previstos na confirmação e ainda seguros", async () => {
  const f = setup();
  const empty = f.tracked(1),
    nowUsed = f.tracked(2),
    changed = f.tracked(3),
    newer = f.tracked(4);
  f.counts.set(nowUsed.id, 1);
  changed.permissions = admin;
  const ids = [empty.id, nowUsed.id, changed.id];
  expect(await cleanRoles(f.asGuild, f.services, f.actor, 8, ids)).toBeUndefined();
  expect(await cleanRoles(f.asGuild, f.services, f.actor, 7, ids)).toBe(1);
  expect(empty.delete).toHaveBeenCalledOnce();
  expect(f.xp.forget).toHaveBeenCalledWith(guildId, empty.id);
  for (const role of [nowUsed, changed, newer]) expect(role.delete).not.toHaveBeenCalled();
});
it("encerra pendência de membro ausente e agenda sincronização no retorno", async () => {
  const f = setup();
  f.guild.members.fetch.mockRejectedValueOnce(
    Object.assign(Error(), { code: RESTJSONErrorCodes.UnknownMember }),
  );
  expect(await f.sync()).toBe(true);
  f.emitter.emit(Events.GuildMemberAdd, f.member);
  await flush();
  expect(f.xp.queue).toHaveBeenCalledWith(guildId, actorId);
  expect(f.api.create).not.toHaveBeenCalled();
});
it("aplica o intervalo e evita repetição, edições e mensagens bloqueadas pelo AutoMod", async () => {
  const f = setup();
  f.automation.protection = {
    ...defaults(),
    mode: "delete",
    filters: ["words"],
    words: ["bloquear"],
  };
  const start = Date.now() - 59000;
  f.levels.cooldown = 15;
  const message = {
    createdTimestamp: start,
    member: f.member,
    author: f.member.user,
    guild: f.guild,
    channelId: other,
    content: "oi",
    deletable: true,
    delete: vi.fn(),
    channel: {
      isDMBased: () => false,
      isThread: () => false,
      permissionsFor: () => none,
      messages: { cache: new Map() },
    },
  };
  for (const [i, content] of ["bloquear", "Oi", "outra", "  OI ", "texto"].entries()) {
    f.emitter.emit(Events.MessageCreate, {
      ...message,
      id: String(i),
      createdTimestamp: start + [0, 1000, 5000, 22000, 45000][i]!,
      content,
    });
    await flush();
  }
  f.emitter.emit(Events.MessageUpdate, message, {
    ...message,
    id: "4",
    editedTimestamp: Date.now(),
  });
  await flush();
  expect(message.delete).toHaveBeenCalledOnce();
  expect(f.xp.credit).toHaveBeenCalledTimes(2);
  expect(f.xp.credit).toHaveBeenCalledWith(guildId, actorId, 7, {
    source: "chat",
    time: start + 1000,
  });
  expect(JSON.stringify(f.xp.credit.mock.calls)).not.toContain("texto");
});
it("concede voz só após um minuto completo entre pessoas elegíveis", async () => {
  const f = setup();
  const state = {
    id: actorId,
    channelId: channelId,
    channel: { type: ChannelType.GuildVoice },
    member: f.member,
    deaf: false,
  };
  const partner = { ...state, id: other, deaf: true };
  const cache = new Map([
    [actorId, state],
    [other, partner],
  ]);
  Object.assign(f.guild, { available: true, voiceStates: { cache } });
  const voice = voiceXp(f.services);
  const tick = (n: number) => voice.tick(f.asGuild, f.snapshot, 100000 + n * 1000);
  await tick(0);
  await tick(60);
  expect(f.xp.credit).not.toHaveBeenCalled();
  partner.deaf = false;
  await tick(65);
  partner.deaf = true;
  voice.changed(f.asGuild, 175000);
  partner.deaf = false;
  voice.changed(f.asGuild, 180000);
  await tick(125);
  expect(f.xp.credit).not.toHaveBeenCalled();
  await tick(140);
  expect(f.xp.credit).toHaveBeenCalledTimes(2);
  expect(f.xp.credit).toHaveBeenCalledWith(guildId, other, 7, { source: "voice", time: 240000 });
  await tick(500);
  voice.reset();
  await tick(560);
  Object.assign(f.guild, { afkChannelId: channelId });
  await tick(620);
  f.levels.enabled = false;
  await tick(680);
  expect(f.xp.credit).toHaveBeenCalledTimes(2);
});
it("recupera as trocas pendentes e solta os eventos ao fechar a conexão", async () => {
  const f = setup();
  const client = Object.assign(new EventEmitter(), {
    isReady: () => true,
    guilds: { cache: new Map([[guildId, f.asGuild]]) },
  });
  Object.assign(f.guild, { available: true, voiceStates: { cache: new Map() } });
  f.xp.due.mockResolvedValue([{ guildId, userId: actorId }]);
  const missing = f.tracked(1);
  f.guild.roles.cache.delete(missing.id);
  const stop = startExperience(client as unknown as Client, f.services, f.log);
  client.emit(Events.ClientReady);
  await flush();
  client.emit(Events.VoiceStateUpdate, {}, { guild: f.guild });
  client.emit(Events.GuildRoleDelete, { id: other, guild: f.guild });
  client.emit(Events.ShardDisconnect);
  client.emit(Events.ShardReconnecting);
  client.emit(Events.ShardResume);
  client.emit(Events.GuildDelete, f.guild);
  await stop();
  expect(f.xp.forget).toHaveBeenCalledWith(guildId, missing.id);
  expect(f.xp.forget).toHaveBeenCalledWith(guildId, other);
  expect(f.roles.add).toHaveBeenCalledOnce();
  expect(client.listenerCount(Events.VoiceStateUpdate)).toBe(0);
});
function form(values: Record<string, string>) {
  return {
    type: InteractionType.ModalSubmit,
    isFromMessage: () => true,
    fields: { getTextInputValue: (key: string) => values[key] ?? "" },
  };
}
it("prévia de Lv 2, cores e limites só entram em vigor após confirmação", async () => {
  const f = setup(false);
  const page = await f.section("levels");
  const enabled = await f.act(page, "nav-enable");
  expect(enabled.text).toContain("Lv 2");
  const format = await f.act(enabled.update, "nav-format", ["✦ {level}"]);
  expect(format.text).toContain("✦ 2");
  const plain = await f.act(format.update, "nav-color");
  const modal = await f.act(plain.update, "edit");
  const limits = { message: "10", voice: "0", max: "20", daily: "300", cooldown: "30" };
  expect(
    (await f.act(modal.showModal, "submit", [], form({ ...limits, max: "250" }))).reply,
  ).toHaveBeenCalledOnce();
  const changed = await f.act(modal.showModal, "submit", [], form(limits));
  expect(changed.text).toContain("✦ 20+");
  expect(f.xp.configure).not.toHaveBeenCalled();
  await f.act(changed.update, "confirm");
  expect(f.xp.configure).toHaveBeenCalledWith(guildId, f.snapshot, {
    enabled: true,
    message: 10,
    voice: 0,
    max: 20,
    daily: 300,
    cooldown: 30,
    format: "✦ {level}",
    colors: false,
  });
  expect(f.services.automation.invalidate).toHaveBeenCalledWith(guildId);
});
it("confere as permissões ao confirmar e permite voltar à central", async () => {
  const f = setup(false);
  const start = await f.section("levels");
  const change = await f.act(start, "nav-enable");
  f.guild.members.me.permissions = none;
  await f.act(change.update, "confirm");
  expect(f.xp.configure).not.toHaveBeenCalled();
  const g = setup();
  expect((await g.act(await g.section("levels"), "nav-back")).update).toHaveBeenCalledOnce();
});
it("impede que só Gerenciar servidor autorize uma troca de cargos", async () => {
  const f = setup(false);
  const change = await f.act(await f.section("levels"), "nav-enable", [], {
    memberPermissions: new PermissionsBitField(P.ManageGuild),
  });
  expect(change.reply).toHaveBeenCalledOnce();
  expect(f.xp.configure).not.toHaveBeenCalled();
});
it("prévia da limpeza revalida membros após a confirmação", async () => {
  const f = setup();
  const role = f.tracked(2);
  const clean = await f.act(await f.section("levels"), "nav-clean");
  expect(clean.text).toContain(role.id);
  f.counts.set(role.id, 1);
  await f.act(clean.editReply, "confirm");
  expect(role.delete).not.toHaveBeenCalled();
});
it.each([true, false])("confirma o saldo esperado ao ajustar o nível · %s", async (valid) => {
  const f = setup();
  if (!valid) f.xp.credit.mockResolvedValue(undefined);
  const choice = await f.act(await f.section("levels"), "nav-person", [actorId]);
  const modal = await f.act(choice.editReply, "edit");
  const preview = await f.act(modal.showModal, "submit", [], form({ total: "100" }));
  expect(preview.text).toContain("Nível 1");
  expect(f.xp.credit).not.toHaveBeenCalled();
  const result = await f.act(preview.update, "confirm");
  expect(f.xp.credit).toHaveBeenCalledWith(guildId, actorId, 7, {
    source: "set",
    expected: 250,
    total: 100,
  });
  expect(result.text).toContain(valid ? "Sincronização" : "Alguém");
});
it.each([true, false])(
  "exibe XP, posição e próximo nível no /rank quando habilitado · %s",
  async (enabled) => {
    const f = setup(enabled);
    const req = request({
      commandName: "rank",
      appPermissions: none,
      guildId,
      guild: f.guild,
      options: {
        getUser: () => null,
        getSubcommandGroup: () => null,
        getSubcommand: () => null,
      },
      user: {
        id: actorId,
        displayName: "Fernn",
        displayAvatarURL: () => "https://cdn.discordapp.com/embed/avatars/0.png",
      },
      deferReply: vi.fn(),
    });
    await f.dispatch(req.input);
    const text = JSON.stringify([req.editReply.mock.calls, req.reply.mock.calls]);
    if (enabled) {
      expect((req.input as { deferReply: unknown }).deferReply).toHaveBeenCalledWith();
      expect(text).toContain("Nível 2");
      expect(text).toContain("200 XP");
      expect(text).toContain("#3");
    } else expect(text).toContain("desativado");
  },
);

it("não exige conteúdo de mensagens para pontuar um evento elegível", async () => {
  const f = setup();
  f.services.messageContent = false;
  const msg = {
    guild: f.guild,
    author: f.member.user,
    member: f.member,
    id: "1",
    createdTimestamp: Date.now(),
    channelId: other,
  };
  f.emitter.emit(Events.MessageCreate, msg);
  await flush();
  expect(f.xp.credit).toHaveBeenCalledOnce();
  f.levels.enabled = false;
  f.emitter.emit(Events.MessageCreate, { ...msg, id: "2", author: { id: other } });
  await flush();
  expect(f.xp.credit).toHaveBeenCalledOnce();
});
it("não concede nem remove um cargo manual que já esteja no perfil", async () => {
  const f = setup();
  const old = f.tracked(1);
  const current = f.tracked(2);
  f.roles.cache.set(old.id, old).set(current.id, current);
  expect(await f.sync()).toBe(true);
  expect(f.xp.grants).not.toHaveBeenCalled();
  expect(f.roles.add).not.toHaveBeenCalled();
  expect(f.roles.remove).not.toHaveBeenCalled();
});
it("preserva concessão anterior convertida em cargo privilegiado", async () => {
  const f = setup();
  const old = f.tracked(1);
  old.permissions = admin;
  f.roles.cache.set(old.id, old);
  f.row.grants = [old.id];
  expect(await f.sync()).toBe(false);
  expect(f.roles.remove).not.toHaveBeenCalled();
});

it("configura avisos e exclusões em um único rascunho e permite limpar seleções", async () => {
  const f = setup();
  const start = await f.act(await f.section("levels"), "nav-options");
  const channel = { componentType: ComponentType.ChannelSelect };
  const notice = await f.act(start.update, "nav-notice", [channelId], channel);
  expect(notice.text).toContain("<#" + channelId + ">");
  const ignore = await f.act(notice.update, "nav-ignore", [channelId], channel);
  const roles = await f.act(ignore.update, "nav-roles", [f.role.id]);
  expect(f.xp.configure).not.toHaveBeenCalled();
  const cleared = await f.act(roles.update, "nav-ignore", [], channel);
  const back = await f.act(cleared.update, "nav-back");
  await f.act(back.update, "confirm");
  expect(f.xp.configure).toHaveBeenCalledWith(guildId, f.snapshot, {
    ...f.levels,
    announce: channelId,
    ignoredChannels: [],
    ignoredRoles: [f.role.id],
  });
});
it("recusa publicar avisos sem acesso no momento da confirmação", async () => {
  const f = setup();
  const view = await f.act(await f.section("levels"), "nav-options");
  const choice = await f.act(view.update, "nav-notice", [channelId], {
    componentType: ComponentType.ChannelSelect,
  });
  f.channel.permissionsFor.mockReturnValue(none);
  await f.act(choice.update, "confirm");
  expect(f.xp.configure).not.toHaveBeenCalled();
});
it("ignora cargos, canais e categorias inclusive nas threads antes de consumir o intervalo", async () => {
  const f = setup();
  const credit = messageXp(f.services);
  const msg = {
    guild: f.guild,
    member: f.member,
    author: f.member.user,
    channelId,
    createdTimestamp: Date.now(),
    content: "abc",
    channel: {
      isDMBased: () => false,
      isThread: () => true,
      parentId: other,
      parent: { parentId: guildId },
    },
  };
  const send = () => credit(msg as unknown as Message, f.snapshot);
  for (const id of [other, channelId, guildId]) {
    f.levels.ignoredChannels = [id];
    await send();
  }
  f.levels.ignoredChannels = [];
  f.levels.ignoredRoles = [f.role.id];
  f.roles.cache.set(f.role.id, f.role);
  await send();
  expect(f.xp.credit).not.toHaveBeenCalled();
  f.roles.cache.clear();
  await send();
  expect(f.xp.credit).toHaveBeenCalledOnce();
});
it("não conta membros ignorados para completar a dupla nem premia canal de voz excluído", async () => {
  const f = setup();
  const partner = { ...f.member, roles: { cache: new Map([[f.role.id, f.role]]) } };
  const state = {
    channelId,
    channel: { type: ChannelType.GuildVoice },
    id: actorId,
    member: f.member,
  };
  const cache = new Map<string, unknown>([
    [actorId, state],
    [other, { ...state, id: other, member: partner }],
  ]);
  Object.assign(f.guild, { available: true, voiceStates: { cache } });
  f.levels.ignoredRoles = [f.role.id];
  const voice = voiceXp(f.services);
  await voice.tick(f.asGuild, f.snapshot, 1000);
  await voice.tick(f.asGuild, f.snapshot, 61000);
  partner.roles.cache.clear();
  voice.changed(f.asGuild, 62000);
  f.levels.ignoredChannels = [channelId];
  await voice.tick(f.asGuild, f.snapshot, 122000);
  expect(f.xp.credit).not.toHaveBeenCalled();
});
it("envia o cartão de nível apenas quando o crédito ultrapassa o limite, sem ping", async () => {
  const f = setup();
  f.levels.announce = channelId;
  Object.assign(f.member.user, { displayName: "Fernn", displayAvatarURL: () => "" });
  const msg = {
    guild: f.guild,
    member: f.member,
    author: f.member.user,
    channelId,
    createdTimestamp: Date.now(),
    content: "abc",
  } as unknown as Message;
  await messageXp(f.services)(msg, f.snapshot);
  expect(f.channel.send).not.toHaveBeenCalled();
  f.xp.credit.mockResolvedValue({ ...f.row, levelUp: true });
  await messageXp(f.services)(msg, f.snapshot);
  expect(f.channel.send).toHaveBeenCalledWith(
    expect.objectContaining({
      allowedMentions: { parse: [] },
      files: [expect.objectContaining({ name: "fernn-level.png" })],
    }),
  );
  f.channel.send.mockRejectedValueOnce(new Error("offline"));
  await messageXp(f.services, f.log)(msg, f.snapshot);
  expect(f.log).toHaveBeenCalledWith("xp.notice_failed", expect.anything());
});
it("pagina o ranking e mostra a posição pessoal em cada página", async () => {
  const f = setup();
  const row = { userId: actorId, total: 260, place: 1, size: 11 };
  f.xp.leaderboard
    .mockResolvedValueOnce([row])
    .mockResolvedValueOnce([{ ...row, userId: other, place: 11 }])
    .mockResolvedValueOnce([row]);
  const start = await f.open("ranking");
  const page = await f.act(start, "nav-next");
  expect(page.text).toContain("Página 2 de 2");
  expect(page.text).toContain("Posição de <@" + actorId + "> · #3");
  expect(page.text).toContain("#11 · Membro · 5555");
  const top = await f.act(page.editReply, "nav-first");
  expect(top.text).toContain("Página 1 de 2");
  expect(top.text).toContain("fernn-xp.png");
  expect(top.text).toContain("Ranking de XP");
  expect(top.text).toContain("Autor");
  expect(top.text).not.toContain("## Ranking de XP");
  expect(top.text).not.toMatch(/fernn_info|ℹ|accent_color|Informação/);
  expect(f.xp.leaderboard.mock.calls.map((c) => c[1])).toEqual([0, 1, 0]);
});
it("separa o ganho do ajuste e consulta dias em UTC sem interpolar períodos vazios", async () => {
  const f = setup();
  const day = Math.floor(Date.now() / 86400000);
  f.xp.history.mockResolvedValue([
    { guildId, userId: actorId, day: day - 7, chat: 60, voice: 40, adjustment: -20, total: 230 },
  ]);
  const first = await f.open("xp-history");
  expect(JSON.stringify(first.mock.calls)).toContain("Nenhuma alteração");
  const next = await f.act(first, "nav-days", ["30"]);
  expect(next.text).not.toMatch(/Página 1 de 1|accent_color|fernn_info|ℹ/);
  expect(next.text).toContain("+100 XP");
  expect(next.text).toContain("-20 XP");
  expect(next.text).toContain("230 XP");
  expect(next.text).toContain("fernn-xp.png");
  expect(f.xp.history).toHaveBeenCalledWith(guildId, actorId, day);
});
it.each(["ranking", "xp-history"])("respeita XP desativado · %s", async (name) => {
  const f = setup(false);
  const start = await f.open(name);
  expect(JSON.stringify(start.mock.calls)).toContain("desativado");
  expect(f.xp.history).not.toHaveBeenCalled();
  expect(f.xp.leaderboard).not.toHaveBeenCalled();
});

it("gera o pódio e os outros sete membros em uma única imagem acessível", async () => {
  const f = setup();
  const rows = Array.from({ length: 10 }, (_, i) => ({
    userId: i === 5 ? actorId : String(90000 + i),
    total: 1200 - i * 10,
    place: i + 1,
    size: 10,
  }));
  for (const row of rows)
    f.guild.members.cache.set(row.userId, {
      user: { displayName: "Pessoa " + row.place, displayAvatarURL: () => "" },
    });
  f.xp.leaderboard.mockResolvedValue(rows);
  const result = await f.open("ranking");
  const payload = result.mock.calls[0]![0] as ReturnType<typeof card> & {
    files: [{ attachment: Buffer }];
  };
  const [gallery] = payload.components[0]!.components;
  if (gallery?.type !== ComponentType.MediaGallery) throw Error("Galeria ausente");
  expect(gallery.items[0]!.description).toContain("#6 · Pessoa 6 · Autor");
  expect(gallery.items[0]!.description).toContain("#10 · Pessoa 10");
  expect(payload.files).toHaveLength(1);
  expect(JSON.stringify(payload.components)).not.toMatch(/custom_id|Expira|Você/);
  const { data, info } = await sharp(payload.files[0].attachment)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixel = (x: number, y: number) => [
    ...data.subarray((info.width * y + x) * 4, (info.width * y + x) * 4 + 4),
  ];
  expect(pixel(0, 0)[3]).toBe(0);
  expect(pixel(600, 180)).toEqual([255, 225, 150, 255]);
  expect(pixel(48, 1135)).not.toEqual(pixel(48, 989));
  expect(JSON.stringify(payload.components)).not.toMatch(/<@|nav-next|fernn_info|accent_color/);
});
it("exibe ranking em texto quando a Fernn não pode anexar imagens", async () => {
  const f = setup();
  f.xp.leaderboard.mockResolvedValue([{ userId: actorId, place: 1, total: 1234, size: 1 }]);
  const req = request({
    commandName: "ranking",
    appPermissions: none,
    guildId,
    guild: f.guild,
    user: f.member.user,
    deferReply: vi.fn(() => {
      Object.assign(req.input, { deferred: true, ephemeral: false });
    }),
  });
  req.editReply.mockResolvedValue({ id: "m" });
  await f.dispatch(req.input);
  const payload = req.editReply.mock.calls[0]![0] as ReturnType<typeof card>;
  expect(payload).not.toHaveProperty("files");
  expect(JSON.stringify(payload.components)).toContain("1.234 XP");
  expect(payload.allowedMentions.parse).toEqual([]);
});
it("não cria imagem nem botões de página sem saldos positivos", async () => {
  const f = setup();
  const payload = (await f.open("ranking")).mock.calls[0]![0] as ReturnType<typeof card>;
  expect(payload).not.toHaveProperty("files");
  expect(JSON.stringify(payload.components)).toContain("Ninguém ganhou XP");
  expect(JSON.stringify(payload.components)).not.toContain("nav-next");
});
it("mantém as duas coroas no empate e acomoda nomes extensos", async () => {
  const entry = {
    place: 1,
    name: "<b>Olá & 🌷</b>".repeat(3),
    total: 1234567,
    photo: Buffer.from("bad"),
    mine: false,
  };
  const png = await ranking([entry, { ...entry, mine: true }], Locale.SpanishES, true);
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  for (const x of [385, 815]) {
    const offset = (info.width * 180 + x) * 4;
    expect([...data.subarray(offset, offset + 4)]).toEqual([255, 225, 150, 255]);
  }
});

it.each(["ranking", "xp-history"])(
  "usa a visibilidade correta no primeiro retorno de /%s",
  async (name) => {
    const f = setup();
    const deferReply = vi.fn();
    const req = request({
      commandName: name,
      appPermissions: none,
      guildId,
      guild: f.guild,
      user: f.member.user,
      deferReply,
    });
    deferReply.mockImplementation((options?: { flags?: number }) => {
      Object.assign(req.input, {
        deferred: true,
        ephemeral: options?.flags === MessageFlags.Ephemeral,
      });
    });
    req.editReply.mockResolvedValue({ id: "m" });
    await f.dispatch(req.input);
    if (name === "ranking") expect(deferReply).toHaveBeenCalledWith();
    else expect(deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
    expect(req.editReply).toHaveBeenCalledOnce();
  },
);
it("mantém o ranking publicado ao expirar a navegação, inclusive o anexo", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  try {
    const f = setup();
    const row = { userId: actorId, total: 260, place: 1, size: 12 };
    f.xp.leaderboard
      .mockResolvedValueOnce([row])
      .mockResolvedValueOnce([{ ...row, place: 11, total: 50 }]);
    const origin = await f.open("ranking");
    const outsider = await f.act(origin, "nav-next", [], { user: { id: other } });
    expect(outsider.reply).toHaveBeenCalledWith(
      expect.objectContaining({ flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }),
    );
    const page = await f.act(origin, "nav-next");
    const last = page.editReply.mock.calls[0]![0] as { files: unknown[] };
    await vi.advanceTimersByTimeAsync(300001);
    const kept = origin.mock.calls[1]![0] as { files: unknown[]; components: unknown[] };
    expect(kept.files).toHaveLength(1);
    expect(kept.files).toEqual(last.files);
    const view = JSON.stringify(kept.components);
    expect(view).toContain("#11");
    expect(view).not.toMatch(/expirou|Expira|custom_id|Você/);
  } finally {
    vi.useRealTimers();
  }
});
