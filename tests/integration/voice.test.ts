import {
  ChannelType,
  Collection,
  Events,
  InteractionType,
  PermissionsBitField,
  PermissionFlagsBits as P,
} from "discord.js";
import { it, expect, vi } from "vitest";
import {
  actorId,
  guildId,
  channelId,
  other,
  roleId,
  admin,
  none,
  fixture,
} from "./automation-fixture.ts";
import type { Room } from "../../src/database/rooms.ts";

const flush = () => new Promise((resolve) => setImmediate(resolve));
const hubId = "666666666666666666";
const room: Room = {
  guildId,
  channelId,
  hubId,
  ownerId: actorId,
  access: { locked: false, allow: [], deny: [] },
};
function setup() {
  const f = fixture({ voice: hubId });
  const { guild, rooms, member } = f;
  const states = new Collection<string, { channelId: string }>();
  const target = { ...member, id: other, voice: { disconnect: vi.fn(), channelId } };
  guild.members.cache.set(other, target);
  const members = new Collection<string, typeof member>([
    [actorId, member],
    [other, target],
  ]);
  const allow = new PermissionsBitField(P.Connect | P.ViewChannel);
  const baseline = { id: roleId, allow, deny: none, type: 0 };
  const permissions = vi.fn((who: unknown) => (who === target ? allow : admin));
  const hub = {
    type: ChannelType.GuildVoice,
    guild,
    id: hubId,
    permissionsFor: permissions,
    permissionOverwrites: { cache: new Map([[roleId, baseline]]) },
    clone: vi.fn(),
  };
  const overwrites = { cache: new Map([[roleId, baseline]]), set: vi.fn() };
  const channel = {
    id: channelId,
    type: ChannelType.GuildVoice,
    guild,
    members,
    name: "Sala",
    userLimit: 0,
    permissionsFor: permissions,
    permissionOverwrites: overwrites,
    delete: vi.fn(),
    edit: vi.fn(),
  };
  const channels = new Map<string, typeof channel | typeof hub>([
    [channelId, channel],
    [hubId, hub],
  ]);
  Object.assign(guild, {
    available: true,
    voiceStates: { cache: states },
    channels: { cache: channels },
  });
  const voice = { channel, channelId, setChannel: vi.fn() };
  Object.assign(member, { voice, displayName: "Ana" });
  hub.clone.mockResolvedValue(channel);
  rooms.get.mockImplementation((_: string, id: string) => (id === channelId ? room : undefined));
  function join() {
    voice.channelId = hubId;
    members.clear();
    f.emitter.emit(
      Events.VoiceStateUpdate,
      { guild, channelId: null },
      { guild, channel: hub, channelId: hubId, member },
    );
  }
  function leave() {
    members.delete(actorId);
    f.emitter.emit(
      Events.VoiceStateUpdate,
      { guild, channelId },
      { guild, channelId: null, member },
    );
  }
  return {
    ...f,
    logs: f.channel,
    channel,
    hub,
    channels,
    voice,
    target,
    permissions,
    members,
    states,
    overwrites,
    join,
    leave,
  };
}

it.each(["save", "denied", "temporary", "afk", "conflict", "disable", "back"])(
  "configura a entrada de voz (%s)",
  async (mode) => {
    const f = setup();
    const menu = await f.section("voice");
    if (mode === "back") {
      expect((await f.act(menu, "nav-back")).text).toContain("Cargos por reação");
      return;
    }
    const change =
      mode === "disable"
        ? await f.act(menu, "nav-disable")
        : await f.act(menu, "nav-channel", [mode === "temporary" ? channelId : hubId]);
    if (mode === "denied") f.permissions.mockReturnValue(none);
    if (mode === "afk") Object.assign(f.guild, { afkChannelId: hubId });
    if (mode === "conflict") f.save.mockResolvedValue(false);
    const result = await f.act(change.update, "confirm");
    if (mode === "save" || mode === "disable")
      expect(f.save).toHaveBeenCalledWith(guildId, 7, mode === "disable" ? {} : { voice: hubId });
    else if (mode === "conflict") expect(result.text).toContain("Alguém");
    else expect(f.save).not.toHaveBeenCalled();
    expect(f.channel.delete).not.toHaveBeenCalled();
  },
);

it.each([
  "normal",
  "existing",
  "bot",
  "no-permission",
  "move-failure",
  "left",
  "failed-db",
  "occupied",
  "inactive",
])("cria e move com segurança (%s)", async (mode) => {
  const f = setup();
  if (mode === "existing") f.rooms.list.mockResolvedValue([room]);
  if (mode === "bot") f.member.user.bot = true;
  if (mode === "no-permission") f.permissions.mockReturnValue(none);
  if (mode === "move-failure") f.voice.setChannel.mockRejectedValue(Error());
  if (mode === "failed-db") f.rooms.add.mockRejectedValue(Error());
  if (mode === "occupied") {
    f.rooms.add.mockRejectedValue(Error());
    f.states.set(other, { channelId });
  }
  if (mode === "left")
    f.rooms.add.mockImplementation(() => {
      f.voice.channelId = "";
    });
  if (mode === "inactive") f.read.mockResolvedValue({ automation: {} });
  f.join();
  await flush();
  if (["inactive", "existing", "bot", "no-permission"].includes(mode))
    expect(f.hub.clone).not.toHaveBeenCalled();
  else {
    expect(f.hub.clone).toHaveBeenCalledWith({ name: "Ana’s room", userLimit: 0 });
    expect(f.rooms.add).toHaveBeenCalledWith(room);
  }
  expect(f.voice.setChannel).toHaveBeenCalledTimes(
    ["normal", "existing", "move-failure"].includes(mode) ? 1 : 0,
  );
  expect(f.channel.delete).toHaveBeenCalledTimes(
    ["move-failure", "left", "failed-db"].includes(mode) ? 1 : 0,
  );
});

it.each([
  "empty",
  "owner",
  "locked",
  "unknown",
  "permanent",
  "deleted",
  "reconnect",
  "unavailable",
  "active",
  "failure",
])("reconcilia somente salas registradas (%s)", async (mode) => {
  const f = setup();
  f.rooms.list.mockResolvedValue([room]);
  if (mode === "permanent") f.rooms.get.mockResolvedValue(undefined);
  if (mode === "unknown") f.channels.delete(channelId);
  if (mode === "unavailable") Object.assign(f.guild, { available: false });
  if (mode === "locked") {
    f.rooms.get.mockResolvedValue({ ...room, access: { ...room.access, locked: true } });
    f.overwrites.cache.clear();
  }
  if (!["owner", "locked", "active"].includes(mode)) f.members.clear();
  if (mode === "failure") f.channel.delete.mockRejectedValue(Error());
  if (mode === "deleted") f.emitter.emit(Events.ChannelDelete, f.channel);
  else if (["unknown", "active", "failure"].includes(mode))
    f.emitter.emit(Events.ClientReady, { guilds: { cache: new Map([[guildId, f.guild]]) } });
  else if (mode === "reconnect") f.emitter.emit(Events.GuildAvailable, f.guild);
  else f.leave();
  await flush();
  expect(f.channel.delete).toHaveBeenCalledTimes(
    ["empty", "reconnect", "failure"].includes(mode) ? 1 : 0,
  );
  expect(f.rooms.remove).toHaveBeenCalledTimes(
    ["empty", "reconnect", "unknown", "deleted"].includes(mode) ? 1 : 0,
  );
  if (mode === "owner") expect(f.rooms.update).toHaveBeenCalledWith({ ...room, ownerId: other });
  if (mode === "locked") expect(f.log).toHaveBeenCalledWith("voice.permissions_changed");
  if (mode === "failure")
    expect(f.log).toHaveBeenCalledWith("voice.restore_failed", expect.anything());
});

it("renomeia e altera o limite após validação e confirmação", async () => {
  const f = setup();
  const edit = await f.act(await f.open("room"), "edit");
  const submit = (limit: string) =>
    f.act(edit.showModal, "submit", [], {
      type: InteractionType.ModalSubmit,
      isFromMessage: () => true,
      fields: { getTextInputValue: (key: string) => (key === "name" ? "Jogos" : limit) },
    });
  expect((await submit("-1")).text).toContain("99");
  const preview = await submit("8");
  expect(f.channel.edit).not.toHaveBeenCalled();
  await f.act(preview.update, "confirm");
  expect(f.channel.edit).toHaveBeenCalledWith({ name: "Jogos", userLimit: 8 });
});
it.each([
  "block",
  "allow",
  "remove",
  "transfer",
  "protected",
  "absent",
  "blockedHub",
  "stale",
  "self",
  "bot",
])("valida o acesso por membro (%s)", async (mode) => {
  const f = setup();
  const selected = await f.act(await f.open("room"), "nav-person", [
    mode === "self" ? actorId : other,
  ]);
  const action = ["allow", "block", "remove"].includes(mode)
    ? mode
    : mode === "protected"
      ? "block"
      : "transfer";
  const preview = await f.act(selected.update, "nav-" + action);
  if (mode === "stale") f.rooms.get.mockResolvedValue({ ...room, ownerId: other });
  if (mode === "absent") f.members.delete(other);
  if (mode === "protected") f.permissions.mockReturnValue(admin);
  if (mode === "blockedHub")
    f.permissions.mockImplementation((who) => (who === f.target ? none : admin));
  if (mode === "self") f.guild.members.cache.set(actorId, f.member);
  if (mode === "bot") f.target.user.bot = true;
  await f.act(preview.update, "confirm");
  expect(f.target.voice.disconnect).toHaveBeenCalledTimes(
    ["block", "remove"].includes(mode) ? 1 : 0,
  );
  expect(f.rooms.update).toHaveBeenCalledTimes(
    ["block", "allow", "transfer"].includes(mode) ? 1 : 0,
  );
  if (mode === "transfer") expect(f.rooms.update).toHaveBeenCalledWith({ ...room, ownerId: other });
  if (mode === "block")
    expect(f.rooms.update).toHaveBeenCalledWith({
      ...room,
      access: { ...room.access, deny: [other] },
    });
});
it.each(["lock", "external", "rollback", "back", "stranger", "stale"])(
  "controle de privacidade (%s)",
  async (mode) => {
    const f = setup();
    if (mode === "stranger") f.rooms.get.mockResolvedValue({ ...room, ownerId: other });
    const view = await f.open("room");
    if (mode === "stranger") {
      expect(JSON.stringify(view.mock.calls)).toContain("sala temporária");
      return;
    }
    const preview = await f.act(view, "nav-privacy");
    if (mode === "back") {
      expect((await f.act(preview.update, "nav-back")).text).toContain("Fechar entrada");
      return;
    }
    if (mode === "stale") f.members.delete(actorId);
    if (mode === "external") f.overwrites.cache.clear();
    if (mode === "rollback") f.rooms.update.mockResolvedValue(false);
    await f.act(preview.update, "confirm");
    expect(f.overwrites.set).toHaveBeenCalledTimes(
      mode === "lock" ? 1 : mode === "rollback" ? 2 : 0,
    );
    if (mode === "lock") {
      const entries: unknown = f.overwrites.set.mock.calls[0]?.[0];
      expect(entries).toContainEqual({ id: roleId, type: 0, allow: P.ViewChannel, deny: 0n });
      expect(entries).toContainEqual({ id: guildId, type: 0, allow: 0n, deny: P.Connect });
      expect(entries).toContainEqual({ id: actorId, type: 1, allow: P.Connect, deny: 0n });
    }
  },
);

function simulateChanges(f: ReturnType<typeof setup>) {
  f.overwrites.set.mockImplementation(
    (rules: { id: string; allow: bigint; deny: bigint; type: number }[]) => {
      f.overwrites.cache.clear();
      for (const rule of rules)
        f.overwrites.cache.set(rule.id, {
          ...rule,
          allow: new PermissionsBitField(rule.allow),
          deny: new PermissionsBitField(rule.deny),
        });
    },
  );
  f.rooms.update.mockImplementation((next: Room) => {
    f.rooms.get.mockResolvedValue(next);
    return true;
  });
}
it("restaura permissões de cargos ao abrir e mantém bloqueios individuais", async ({
  onTestFinished,
}) => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const f = setup();
  simulateChanges(f);
  async function confirmPrivacy() {
    const view = await f.act(await f.open("room"), "nav-privacy");
    return f.act(view.update, "confirm");
  }
  const original = f.overwrites.cache.get(roleId);
  await confirmPrivacy();
  expect(f.overwrites.cache.get(guildId)?.deny.has(P.Connect)).toBe(true);
  for (const action of ["allow", "block"]) {
    vi.advanceTimersByTime(2100);
    const pick = await f.act(await f.open("room"), "nav-person", [other]);
    const preview = await f.act(pick.update, "nav-" + action);
    const result = await f.act(preview.update, "confirm");
    expect(result.text).toContain("Sala atualizada");
    expect(f.overwrites.cache.get(other)?.allow.has(P.Connect)).toBe(action === "allow");
  }
  vi.advanceTimersByTime(2100);
  await confirmPrivacy();
  expect(f.overwrites.cache.has(guildId)).toBe(false);
  expect(f.overwrites.cache.get(other)?.deny.has(P.Connect)).toBe(true);
  expect(f.overwrites.cache.get(roleId)).toEqual(original);
});
it("transfere o controle da sala fechada quando o dono sai", async () => {
  const f = setup();
  simulateChanges(f);
  const preview = await f.act(await f.open("room"), "nav-privacy");
  await f.act(preview.update, "confirm");
  f.leave();
  await flush();
  expect(f.overwrites.cache.get(other)?.allow.has(P.Connect)).toBe(true);
  expect(f.overwrites.cache.has(actorId)).toBe(false);
  expect(f.rooms.update).toHaveBeenLastCalledWith(expect.objectContaining({ ownerId: other }));
});
it("entrega a um participante humano uma sala que ficou só com bots", async () => {
  const f = setup();
  f.members.delete(actorId);
  f.emitter.emit(
    Events.VoiceStateUpdate,
    { guild: f.guild, channelId: null },
    { guild: f.guild, member: f.target, channelId },
  );
  await flush();
  expect(f.rooms.update).toHaveBeenCalledWith({ ...room, ownerId: other });
});
it("serializa duas entradas do mesmo membro e evita salas duplicadas", async () => {
  const f = setup();
  f.rooms.add.mockImplementation(() => {
    f.rooms.list.mockResolvedValue([room]);
  });
  f.join();
  f.join();
  await flush();
  expect(f.hub.clone).toHaveBeenCalledOnce();
  expect(f.rooms.add).toHaveBeenCalledOnce();
});

it("não remove uma sala ocupada com o cache de membros incompleto", async () => {
  const f = setup();
  f.states.set(other, { channelId });
  f.members.clear();
  f.leave();
  await flush();
  expect(f.channel.delete).not.toHaveBeenCalled();
  expect(f.rooms.remove).not.toHaveBeenCalled();
});
it("promove um convidado e mantém as demais regras ao transferir automaticamente", async () => {
  const f = setup();
  f.rooms.get.mockResolvedValue({
    ...room,
    access: { locked: false, allow: [other], deny: [roleId] },
  });
  f.leave();
  await flush();
  expect(f.rooms.update).toHaveBeenCalledWith({
    ...room,
    ownerId: other,
    access: { locked: false, allow: [], deny: [roleId] },
  });
});
it("não altera a entrada nem cria salas sem uma configuração ativa", async () => {
  const f = setup();
  f.read.mockResolvedValue({ automation: {}, revision: 7 });
  f.join();
  await flush();
  expect(f.hub.clone).not.toHaveBeenCalled();
  const view = await f.section("voice");
  expect(JSON.stringify(view.mock.calls)).not.toContain(":confirm");
  const selection = await f.act(view, "nav-channel", [hubId]);
  await f.act(selection.update, "confirm");
  expect(f.save).toHaveBeenCalledWith(guildId, 7, { voice: hubId });
});
it("não move a pessoa após ela deixar a sala enquanto o painel estava aberto", async () => {
  const f = setup();
  const pick = await f.act(await f.open("room"), "nav-person", [other]);
  const review = await f.act(pick.update, "nav-remove");
  f.members.delete(other);
  await f.act(review.update, "confirm");
  expect(f.target.voice.disconnect).not.toHaveBeenCalled();
});

it("desbloqueia uma pessoa sem alterar as restrições do canal de entrada", async () => {
  const f = setup();
  f.rooms.get.mockResolvedValue({ ...room, access: { ...room.access, deny: [other] } });
  f.overwrites.cache.set(other, {
    id: other,
    type: 1,
    allow: none,
    deny: new PermissionsBitField(P.Connect),
  });
  const pick = await f.act(await f.open("room"), "nav-person", [other]);
  const review = await f.act(pick.update, "nav-allow");
  await f.act(review.update, "confirm");
  expect(f.rooms.update).toHaveBeenCalledWith(room);
  expect(f.overwrites.set).toHaveBeenCalledWith([
    { id: roleId, type: 0, allow: P.Connect | P.ViewChannel, deny: 0n },
  ]);
});
it("recusa uma transferência se a pessoa voltar à triagem", async () => {
  const f = setup();
  const pick = await f.act(await f.open("room"), "nav-person", [other]);
  const review = await f.act(pick.update, "nav-transfer");
  f.target.pending = true;
  await f.act(review.update, "confirm");
  expect(f.rooms.update).not.toHaveBeenCalled();
});

it("registra criação, transferência e exclusão no canal de auditoria de voz", async () => {
  const f = setup();
  const logId = "777777777777777777";
  f.guild.channels.cache.set(logId, { ...f.logs, id: logId });
  f.read.mockResolvedValue({
    automation: { voice: hubId, events: { channel: logId, groups: ["voice"] } },
  });
  f.join();
  await flush();
  f.members.set(other, f.target);
  f.leave();
  await flush();
  f.rooms.get.mockResolvedValue({ ...room, ownerId: other });
  f.emitter.emit(Events.ChannelDelete, f.channel);
  await flush();
  expect(
    f.audit.insert.mock.calls
      .map(([row]) => row)
      .filter((row) => row.action.startsWith("room"))
      .map((row) => [row.action, row.targetId]),
  ).toEqual([
    ["roomCreate", actorId],
    ["roomTransfer", other],
    ["roomDelete", other],
  ]);
});
