import { loadPreferences } from "../../src/i18n/index.ts";
import { EventEmitter } from "node:events";
import {
  Events,
  Locale,
  InteractionType,
  PermissionFlagsBits as P,
  PermissionsBitField,
  RESTJSONErrorCodes,
  type Guild,
  type Client,
} from "discord.js";
import { afterEach, expect, it, vi } from "vitest";
import { beginEmergency, endEmergency, recoverEmergencies } from "../../src/discord/emergency.ts";
import { raidDefaults } from "../../src/discord/raid.ts";
import type { RaidConfig } from "../../src/database/automation.ts";
import type { RaidStore, Incident } from "../../src/database/raids.ts";
import { fixture, guildId, channelId, other, actorId, none, admin } from "./automation-fixture.ts";

const flush = () => new Promise((resolve) => setImmediate(resolve));
afterEach(() => {
  vi.useRealTimers();
  loadPreferences({ users: new Map(), guilds: new Map() });
});
function setup(change: Partial<RaidConfig> = {}) {
  const raid: RaidConfig = {
    ...raidDefaults(),
    mode: "active",
    joins: 3,
    channels: [other],
    ...change,
  };
  const f = fixture({ raid });
  const snapshot = { automation: { raid }, revision: 7, logChannelId: channelId };
  f.read.mockResolvedValue(snapshot);
  f.services.moderation.logChannel.mockResolvedValue(channelId);
  let incident: Incident | undefined;
  const raids = {
    get: vi.fn<RaidStore["get"]>(async () => structuredClone(incident)),
    open: vi.fn<RaidStore["open"]>(async (id, until) => {
      if (incident) return;
      incident = { guildId: id, id: "abc", until, locks: [], retryAt: null };
      return structuredClone(incident);
    }),
    save: vi.fn<RaidStore["save"]>(async (row) => {
      incident = structuredClone(row);
      return true;
    }),
    close: vi.fn<RaidStore["close"]>(async () => {
      incident = undefined;
      return true;
    }),
    due: vi.fn<RaidStore["due"]>(async () =>
      incident &&
      incident.until.getTime() <= Date.now() &&
      (!incident.retryAt || incident.retryAt.getTime() <= Date.now())
        ? [{ guildId, id: incident.id }]
        : [],
    ),
  };
  const services = Object.assign(f.services, { raids });
  const send = new PermissionsBitField(P.SendMessages);
  const cache = new Map<string, { allow: PermissionsBitField; deny: PermissionsBitField }>();
  const edit = vi.fn(async (id: string, options: { SendMessages: boolean | null }) => {
    cache.set(id, {
      allow: options.SendMessages ? send : none,
      deny: options.SendMessages === false ? send : none,
    });
  });
  const remove = vi.fn(async (id: string) => cache.delete(id));
  const target = {
    ...f.channel,
    id: other,
    permissionOverwrites: { cache, edit, delete: remove },
    permissionsFor: vi.fn(() => admin),
  };
  f.guild.channels.cache.set(other, target);
  const fetch = vi.fn(async () => target);
  Object.assign(f.guild.channels, { fetch });
  const guild = Object.assign(f.guild, { available: true }) as unknown as Guild;
  const timeout = vi.fn();
  function member(id: string, created = Date.now() - 360000000, joined = Date.now()) {
    return {
      ...f.member,
      id,
      user: { id, bot: false, createdTimestamp: created },
      permissions: none,
      joinedTimestamp: joined,
      moderatable: true,
      isCommunicationDisabled: () => false,
      disableCommunicationUntil: timeout,
    };
  }
  function join(id: string, created?: number, joined?: number) {
    const person = member(id, created, joined);
    f.guild.members.fetch.mockResolvedValue(person);
    f.emitter.emit(Events.GuildMemberAdd, person);
    return person;
  }
  const start = () => beginEmergency(services, guild, 7);
  const stop = () => endEmergency(services, guild, "abc", actorId);
  return {
    ...f,
    guild,
    snapshot,
    services,
    raids,
    row: () => incident,
    cache,
    edit,
    remove,
    target,
    fetch,
    join,
    memberData: member,
    timeout,
    start,
    stop,
    send,
  };
}
it("começa desativada e não age sem canal privado", async () => {
  expect(raidDefaults().mode).toBe("off");
  for (const kind of ["off", "public", "missing"]) {
    const f = setup({ ageHours: 24 });
    if (kind === "off") f.snapshot.automation.raid.mode = "off";
    if (kind === "public") f.channel.permissionsFor.mockReturnValue(admin);
    if (kind === "missing") f.read.mockResolvedValue({ ...f.snapshot, logChannelId: null });
    for (const id of ["a", "b", "c"]) f.join(id, Date.now() - 5000);
    await flush();
    expect(f.raids.open).not.toHaveBeenCalled();
    expect(f.timeout).not.toHaveBeenCalled();
    expect(f.audit.insert).not.toHaveBeenCalled();
  }
});
it("simula uma onda sem punir e agrupa os avisos de contas novas", async () => {
  const f = setup({ mode: "simulate", ageHours: 24 });
  const now = Date.now();
  for (const id of ["a", "a", "b", "c", "d"]) f.join(id, now - 5000, now);
  await flush();
  expect(f.audit.insert.mock.calls.filter(([row]) => row.action === "young")).toHaveLength(4);
  expect(f.audit.insert.mock.calls.filter(([row]) => row.action === "raid")).toHaveLength(1);
  expect(f.channel.send).toHaveBeenCalledTimes(2);
  expect(f.timeout).not.toHaveBeenCalled();
  expect(f.edit).not.toHaveBeenCalled();
});
it("ignora bots, equipe, entradas antigas e repetições na janela", async () => {
  const f = setup();
  const member = f.memberData("staff");
  f.emitter.emit(Events.GuildMemberAdd, { ...member, permissions: admin });
  f.emitter.emit(Events.GuildMemberAdd, { ...member, user: { ...member.user, bot: true } });
  f.join("a");
  f.join("a");
  f.join("b");
  f.join("c", undefined, Date.now() - 17000);
  await flush();
  expect(f.edit).not.toHaveBeenCalled();
  f.join("c");
  f.join("d");
  await flush();
  expect(f.edit).toHaveBeenCalledExactlyOnceWith(
    guildId,
    { SendMessages: false },
    expect.anything(),
  );
  expect(f.raids.save.mock.invocationCallOrder[0]).toBeLessThan(
    f.edit.mock.invocationCallOrder[0]!,
  );
  expect(f.row()?.locks).toEqual([{ channel: other, previous: "absent" }]);
  expect(f.audit.insert.mock.calls.map(([r]) => r.action)).toEqual(["raid", "raid"]);
});
it("limita o silenciamento ao tempo que falta para atingir a idade", async () => {
  const f = setup({ ageHours: 1 });
  const now = Date.now();
  f.join("a", now - 3600000 + 20000, now);
  await flush();
  expect(f.timeout).toHaveBeenCalledWith(now + 20000, expect.any(String));
  expect(f.audit.insert.mock.calls[0]![0].body).toContain("Timeout ends");
  f.join("b", now - 3600000, now);
  await flush();
  expect(f.timeout).toHaveBeenCalledOnce();
});
it.each(["already", "hierarchy", "rejoin", "staff", "changed", "denied"])(
  "revalida a conta antes de restringir (%s)",
  async (kind) => {
    const f = setup({ ageHours: 24 });
    const person = f.memberData("m", Date.now() - 20000);
    if (kind === "changed")
      f.read.mockResolvedValueOnce(f.snapshot).mockResolvedValue({ ...f.snapshot, revision: 8 });

    const fresh = {
      ...person,
      joinedTimestamp: person.joinedTimestamp + (kind === "rejoin" ? 1 : 0),
      moderatable: kind !== "hierarchy",
      permissions: kind === "staff" ? admin : none,
      isCommunicationDisabled: () => kind === "already",
    };
    if (kind === "denied") f.member.guild.members.fetch.mockRejectedValueOnce(Error());
    else f.member.guild.members.fetch.mockResolvedValueOnce(fresh);
    f.emitter.emit(Events.GuildMemberAdd, person);
    await flush();
    expect(f.timeout).not.toHaveBeenCalled();
  },
);
it.each(["absent", "inherit", "allow"])(
  "restaura envio anterior sem tocar em outras permissões (%s)",
  async (kind) => {
    const f = setup();
    if (kind !== "absent")
      f.cache.set(guildId, { allow: kind === "allow" ? f.send : none, deny: none });
    expect(await f.start()).toBe(1);
    expect(f.row()?.locks[0]?.previous).toBe(kind);
    expect(await f.stop()).toBe(true);
    if (kind === "absent") expect(f.remove).toHaveBeenCalledOnce();
    else
      expect(f.edit).toHaveBeenLastCalledWith(
        guildId,
        { SendMessages: kind === "allow" ? true : null },
        expect.anything(),
      );
    expect(f.row()).toBeUndefined();
  },
);
it.each(["blocked", "manual", "denied", "stale", "403", "store"])(
  "preserva bloqueios anteriores e falha com segurança (%s)",
  async (kind) => {
    const f = setup();
    if (kind === "blocked") f.cache.set(guildId, { allow: none, deny: f.send });
    if (kind === "manual") f.services.moderation.locked.mockResolvedValue({});
    if (kind === "denied") f.target.permissionsFor.mockReturnValue(none);
    if (kind === "stale") f.read.mockResolvedValue({ ...f.snapshot, revision: 8 });
    if (kind === "403") f.edit.mockRejectedValueOnce(Object.assign(Error(), { status: 403 }));
    if (kind === "store") f.raids.save.mockRejectedValueOnce(Error());
    await f.start();
    expect(f.edit).toHaveBeenCalledTimes(kind === "403" ? 1 : 0);
    expect(f.row()).toBeUndefined();
    expect(f.remove).not.toHaveBeenCalled();
  },
);
it("não sobrescreve mudanças manuais e ignora operações antigas", async () => {
  const f = setup();
  await Promise.all([f.start(), f.start()]);
  expect(f.edit).toHaveBeenCalledOnce();
  expect(await endEmergency(f.services, f.guild, "abc")).toBeUndefined();
  expect(await endEmergency(f.services, f.guild, "stale", actorId)).toBeUndefined();
  f.cache.set(guildId, { allow: f.send, deny: none });
  await f.stop();
  expect(f.edit).toHaveBeenCalledOnce();
  expect(f.remove).not.toHaveBeenCalled();
});
it("mantém permissões novas se uma exceção foi adicionada durante o bloqueio", async () => {
  const f = setup();
  await f.start();
  f.cache.set(guildId, { allow: new PermissionsBitField(P.AttachFiles), deny: f.send });
  await f.stop();
  expect(f.remove).not.toHaveBeenCalled();
  expect(f.edit).toHaveBeenLastCalledWith(guildId, { SendMessages: null }, expect.anything());
});
it("recupera permissões após reinício e tenta de novo em caso de falha", async () => {
  vi.useFakeTimers();
  const f = setup({ minutes: 1 });
  await f.start();
  vi.advanceTimersByTime(61000);
  f.remove.mockRejectedValueOnce(Error());
  const client = Object.assign(new EventEmitter(), {
    isReady: () => true,
    guilds: { cache: new Map([[guildId, f.guild]]) },
  });
  const stop = recoverEmergencies(client as unknown as Client, f.services, f.log);
  client.emit(Events.ClientReady);
  await vi.advanceTimersByTimeAsync(1);
  expect(f.row()?.retryAt).toBeInstanceOf(Date);
  await vi.advanceTimersByTimeAsync(59000);
  expect(f.remove).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(2000);
  expect(f.row()).toBeUndefined();
  expect(f.remove).toHaveBeenCalledTimes(2);
  await stop();
});
it("encerra a restauração se o canal foi excluído", async () => {
  const f = setup();
  await f.start();
  f.fetch.mockRejectedValueOnce(
    Object.assign(Error(), { code: RESTJSONErrorCodes.UnknownChannel }),
  );
  expect(await f.stop()).toBe(true);
  expect(f.row()).toBeUndefined();
});
it("salva limites, modo e canais só após a confirmação", async () => {
  const f = setup({ mode: "off", channels: [] });
  const page = await f.section("raid");
  const choice = await f.act(page, "nav-mode", ["active"]);
  const wrong = await f.act(choice.update, "nav-channel", [channelId]);
  expect(wrong.text).toContain("Retire o canal");
  const selected = await f.act(wrong.update, "nav-channel", [other]);
  const modal = await f.act(selected.update, "edit");
  const fields = { joins: "4", seconds: "10", ageHours: "24", minutes: "10" };
  const submit = (joins: string) =>
    f.act(modal.showModal, "submit", [], {
      type: InteractionType.ModalSubmit,
      isFromMessage: () => true,
      fields: { getTextInputValue: (key: keyof typeof fields) => ({ ...fields, joins })[key] },
    });
  expect((await submit("1")).reply).toHaveBeenCalledOnce();
  const updated = await submit("4");
  expect(updated.text).toContain("4 entradas");
  expect(f.save).not.toHaveBeenCalled();
  await f.act(updated.update, "confirm");
  expect(f.save).toHaveBeenCalledWith(guildId, 7, {
    raid: { mode: "active", channels: [other], joins: 4, seconds: 10, ageHours: 24, minutes: 10 },
  });
  expect(f.edit).not.toHaveBeenCalled();
});
it("permite iniciar e encerrar manualmente após revisão", async () => {
  const f = setup();
  const page = await f.section("raid");
  const preview = await f.act(page, "nav-start");
  expect(f.edit).not.toHaveBeenCalled();
  await f.act(preview.update, "confirm");
  expect(f.edit).toHaveBeenCalledOnce();
  expect(f.audit.insert.mock.calls[0]![0].actorId).toBe(actorId);
  const again = setup();
  await again.start();
  const stop = await again.act(await again.section("raid"), "nav-stop");
  await again.act(stop.update, "confirm");
  expect(again.remove).toHaveBeenCalledOnce();
});
it("bloqueia alterações sem permissão ou durante uma emergência", async () => {
  const f = setup();
  const page = await f.section("raid");
  const preview = await f.act(page, "nav-start");
  f.member.permissions = none;
  await f.act(preview.update, "confirm");
  expect(f.edit).not.toHaveBeenCalled();
  const busy = setup();
  await busy.start();
  const draft = await busy.act(await busy.section("raid"), "nav-mode", ["off"]);
  const saved = await busy.act(draft.update, "confirm");
  expect(saved.text).toContain("Emergência em andamento");
  expect(busy.save).not.toHaveBeenCalled();
});

it("revalida a idade após nova entrada sem somar o membro duas vezes", async () => {
  const f = setup({ ageHours: 1 });
  const now = Date.now();
  f.join("a", now - 50000, now - 1000);
  await flush();
  f.join("a", now - 50000, now);
  await flush();
  f.join("b");
  await flush();
  expect(f.timeout).toHaveBeenCalledTimes(2);
  expect(f.edit).not.toHaveBeenCalled();
});
it("aceita a janela configurada de dois minutos e rejeita contas fora dela", async () => {
  const f = setup({ seconds: 120 });
  const now = Date.now();
  f.join("a", undefined, now - 121000);
  f.join("b", undefined, now - 91000);
  f.join("c");
  await flush();
  expect(f.edit).not.toHaveBeenCalled();
  f.join("d");
  await flush();
  expect(f.edit).toHaveBeenCalledOnce();
});
it("preserva a recuperação se o Discord perder a confirmação da troca", async () => {
  const f = setup();
  f.edit.mockImplementationOnce(async () => {
    f.cache.set(guildId, { allow: none, deny: f.send });
    throw Error();
  });
  expect(await f.start()).toBe(0);
  expect(f.row()?.locks).toHaveLength(1);
  expect(await f.stop()).toBe(true);
  expect(f.remove).toHaveBeenCalledOnce();
});
it("não mexe em um bloqueio manual registrado durante o incidente", async () => {
  const f = setup();
  await f.start();
  f.services.moderation.locked.mockResolvedValue({});
  await f.stop();
  expect(f.remove).not.toHaveBeenCalled();
  expect(f.edit).toHaveBeenCalledOnce();
});
it("exige canal privado e confirma as permissões dos dois lados", async () => {
  const f = setup({ mode: "off", ageHours: 1 });
  const page = await f.section("raid");
  f.channel.permissionsFor.mockReturnValueOnce(admin).mockReturnValueOnce(admin);
  expect((await f.act(page, "nav-mode", ["simulate"])).text).toContain("canal privado");
  const g = setup({ mode: "off", ageHours: 1 });
  const next = await g.act(await g.section("raid"), "nav-mode", ["active"]);
  g.member.permissions = new PermissionsBitField(P.ManageRoles);
  const denied = await g.act(next.update, "confirm");
  expect(denied.text).toContain("Moderar membros");
  expect(g.save).not.toHaveBeenCalled();
});

it.each([
  [Locale.PortugueseBR, "Iniciar emergência"],
  [Locale.SpanishES, "Iniciar emergencia"],
  [Locale.EnglishUS, "Start emergency"],
] as const)("apresenta limites e confirmação em %s", async (lng, start) => {
  loadPreferences({ users: new Map([[actorId, lng]]), guilds: new Map() });
  const f = setup();
  const page = await f.section("raid");
  const modal = await f.act(page, "edit");
  expect(modal.showModal).toHaveBeenCalledOnce();
  const review = await f.act(page, "nav-start");
  expect(review.text).toContain(start);
  const back = await f.act(review.update, "nav-back");
  expect(back.text).toContain(start);
  expect(f.raids.open).not.toHaveBeenCalled();
});
it("refaz só a restauração que falhou e encerra após recuperar acesso", async () => {
  const second = "666666666666666666";
  const f = setup({ channels: [other, second] });
  const g = setup();
  const target = { ...g.target, id: second };
  f.member.guild.channels.cache.set(second, target);
  f.fetch.mockResolvedValueOnce(f.target).mockResolvedValueOnce(target);
  expect(await f.start()).toBe(2);
  f.fetch
    .mockResolvedValueOnce(f.target)
    .mockRejectedValueOnce(Object.assign(Error(), { code: 50013 }));
  expect(await f.stop()).toBe(false);
  expect(f.row()?.locks).toEqual([{ channel: second, previous: "absent" }]);
  expect(f.remove).toHaveBeenCalledOnce();
  f.fetch.mockResolvedValueOnce(target);
  expect(await f.stop()).toBe(true);
  expect(g.remove).toHaveBeenCalledOnce();
  expect(f.remove).toHaveBeenCalledOnce();
  expect(f.row()).toBeUndefined();
});
it("reconfere permissões da Fernn depois da seleção", async () => {
  const f = setup({ mode: "off", ageHours: 12 });
  const draft = await f.act(await f.section("raid"), "nav-mode", ["active"]);
  f.target.permissionsFor.mockReturnValue(none);
  const denied = await f.act(draft.update, "confirm");
  expect(denied.text).toContain("Gerenciar cargos");
  expect(f.save).not.toHaveBeenCalled();
  const g = setup({ mode: "off", ageHours: 6, channels: [] });
  g.member.guild.members.me.permissions = none;
  const next = await g.act(await g.section("raid"), "nav-mode", ["active"]);
  expect(next.text).toContain("Moderar membros");
  expect(next.text).not.toContain(":confirm");
});
it("rejeita o canal da equipe mesmo se configurado depois da proteção", async () => {
  const f = setup({ channels: [channelId] });
  expect(await f.start()).toBe(0);
  expect(f.fetch).not.toHaveBeenCalled();
  expect(f.edit).not.toHaveBeenCalled();
});
it("não aplica restrição se a idade mínima já for atingida ao processar a entrada", async () => {
  const f = setup({ ageHours: 1 });
  const now = Date.now();
  f.join("m", now - 3600000 - 2000, now - 3000);
  await flush();
  expect(f.timeout).not.toHaveBeenCalled();
  expect(f.audit.insert).not.toHaveBeenCalled();
});
