import { it, vi, expect } from "vitest";
import {
  Locale,
  Events,
  InteractionType,
  PermissionsBitField,
  PermissionFlagsBits as P,
  DiscordAPIError,
} from "discord.js";
import { defaults } from "../../src/discord/filters.ts";
import { profiles, preset, required, type Progression } from "../../src/discord/policy.ts";
import {
  fixture,
  actorId,
  guildId,
  none,
  admin,
  other,
  channelId,
  roleId,
} from "./automation-fixture.ts";
import { summary } from "../../src/commands/records.ts";

import type { RecordAction } from "../../src/database/moderation.ts";

function setup(mode: Progression["mode"] = "active") {
  const progression = { ...preset("strict", defaults(), true).progression, mode };
  const protection = {
    ...defaults(),
    filters: ["words" as const, "invite" as const],
    words: ["teste"],
    mode: mode === "active" ? ("delete" as const) : ("simulate" as const),
  };
  const automation = { progression, protection };
  const f = fixture(automation);
  const snapshot = { revision: 7, automation, logChannelId: channelId };
  f.read.mockResolvedValue(snapshot);
  const strikes = {
    reserve: vi.fn().mockResolvedValue(1),
    stats: vi.fn().mockResolvedValue({ events: [], actions: [], active: [] }),
  };
  Object.assign(f.services, { strikes, messageContent: true });
  const store = f.services.moderation;
  store.begin.mockResolvedValue(true);
  const member = {
    ...f.member,
    permissions: none,
    manageable: true,
    kickable: true,
    bannable: true,
    moderatable: true,
    joinedTimestamp: 123,
    send: vi.fn(),
    timeout: vi.fn(),
    kick: vi.fn(),
    ban: vi.fn(),
  };
  f.guild.members.fetch.mockResolvedValue(member);
  const message = {
    guild: f.guild,
    author: member.user,
    member,
    channelId: other,
    id: "888888888888888888",
    channel: {
      isDMBased: () => false,
      isThread: () => false,
      permissionsFor: () => none,
      messages: { cache: new Map() },
    },
    createdTimestamp: Date.now(),
    content: "teste discord.gg/privado",
    deletable: true,
    delete: vi.fn(),
  };
  async function send(total = 1) {
    strikes.reserve.mockResolvedValue(total);
    f.emitter.emit(Events.MessageCreate, message);
    await new Promise((resolve) => setImmediate(resolve));
    expect(f.log).not.toHaveBeenCalledWith("event.failed", expect.anything());
    return f.audit.insert.mock.calls[0]?.[0].body;
  }
  return { ...f, store, strikes, snapshot, progression, protection, target: member, message, send };
}

it.each([1, 2, 3, 4, 5, 6, 7])(
  "aplica uma única etapa para duas regras simultâneas na infração %i",
  async (total) => {
    const f = setup();
    const result = await f.send(total);
    expect(result).toContain("Strike " + total);
    expect(result).not.toContain("privado");
    expect(f.message.delete).toHaveBeenCalledOnce();
    expect(f.strikes.reserve).toHaveBeenCalledOnce();
    expect(f.strikes.reserve).toHaveBeenCalledWith(
      expect.objectContaining({ id: f.message.id, guildId, targetId: actorId, simulated: false }),
      7,
    );
    expect(f.target.send).toHaveBeenCalledOnce();
    expect(f.target.timeout).toHaveBeenCalledTimes(total === 3 || total === 4 ? 1 : 0);
    if (total === 3 || total === 4)
      expect(f.target.timeout).toHaveBeenCalledWith(
        total === 3 ? 600000 : 3600000,
        expect.any(String),
      );
    expect(f.target.kick).toHaveBeenCalledTimes(total === 5 ? 1 : 0);
    expect(f.target.ban).toHaveBeenCalledTimes(total >= 6 ? 1 : 0);
    if (total === 1) expect(f.store.begin).not.toHaveBeenCalled();
    else {
      const action = total === 2 ? "warn" : total <= 4 ? "timeout" : total === 5 ? "kick" : "ban";
      expect(f.store.finish).toHaveBeenCalledWith(
        expect.objectContaining({
          id: f.message.id,
          action,
          detail: "automod",
          expiresAt: total === 2 ? (expect.any(Date) as unknown) : null,
        }),
        "done",
        expect.any(Date),
      );
    }
  },
);
it("simula até o banimento sem excluir, criar casos ou enviar mensagens privadas", async () => {
  const f = setup("simulate");
  expect(await f.send(6)).toContain("Simulation");
  expect(f.strikes.reserve).toHaveBeenCalledWith(expect.objectContaining({ simulated: true }), 7);
  expect(f.store.begin).not.toHaveBeenCalled();
  expect(f.message.delete).not.toHaveBeenCalled();
  expect(f.target.send).not.toHaveBeenCalled();
  expect(f.target.ban).not.toHaveBeenCalled();
});
it.each([
  "manual",
  "log",
  "owner",
  "moderator",
  "hierarchy",
  "timeout",
  "kick",
  "ban",
  "revision",
  "joined",
  "role",
  "bot",
  "repeat",
  "delete",
  "conflict",
  "database",
  "missing",
  "mode",
] as const)("evita penalidade indevida · %s", async (kind) => {
  const f = setup();
  const { target: t } = f;
  let total = 6;
  switch (kind) {
    case "manual":
      f.progression.mode = "off";
      break;
    case "log":
      f.progression.steps[5] = "log";
      break;
    case "owner":
      f.guild.ownerId = t.id;
      break;
    case "moderator":
      t.permissions = new PermissionsBitField(P.KickMembers);
      break;
    case "hierarchy":
      t.manageable = false;
      break;
    case "timeout":
      total = 3;
      Object.assign(t, { communicationDisabledUntilTimestamp: Date.now() + 7200000 });
      break;
    case "kick":
      t.kickable = false;
      total = 5;
      break;
    case "ban":
      t.bannable = false;
      break;
    case "revision":
      f.guild.members.fetch.mockImplementation(() => {
        f.read.mockResolvedValue({ ...f.snapshot, revision: 8 });
        return t;
      });
      break;
    case "joined":
      f.guild.members.fetch.mockResolvedValue({ ...t, joinedTimestamp: 124 });
      break;
    case "role":
      f.protection.roles = [roleId];
      f.guild.members.fetch.mockImplementation(() => {
        f.roles.cache.set(roleId, f.role);
        return t;
      });
      break;
    case "bot":
      f.guild.members.me.permissions = new PermissionsBitField(P.ManageMessages);
      break;
    case "repeat":
      f.strikes.reserve.mockResolvedValueOnce(undefined);
      break;
    case "delete":
      f.message.delete.mockRejectedValue(Error("hidden"));
      break;
    case "conflict":
      f.store.begin.mockResolvedValue(false);
      break;
    case "database":
      f.strikes.reserve.mockRejectedValueOnce(Error("hidden"));
      break;
    case "missing":
      Object.assign(f.services, { strikes: undefined });
      break;
    case "mode":
      f.progression.mode = "simulate";
      break;
  }
  await f.send(total);
  expect(t.ban).not.toHaveBeenCalled();
  expect(t.send).not.toHaveBeenCalled();
  expect(t.timeout).not.toHaveBeenCalled();
  expect(t.kick).not.toHaveBeenCalled();
  expect(f.store.finish).not.toHaveBeenCalled();
  expect(JSON.stringify(f.log.mock.calls)).not.toContain("hidden");
  if (["moderator", "delete", "owner"].includes(kind))
    expect(f.strikes.reserve).not.toHaveBeenCalled();
});
it.each(["unknown", "failed"] as const)(
  "registra a falha do Discord sem repetir a ação · %s",
  async (status) => {
    const f = setup();
    const error =
      status === "failed"
        ? Object.assign(Object.create(DiscordAPIError.prototype) as Error, { status: 403 })
        : Error();
    f.target.ban.mockRejectedValue(error);
    await f.send(6);
    expect(f.store.finish).toHaveBeenCalledWith(expect.anything(), status, expect.any(Date));
    expect(f.target.send).not.toHaveBeenCalled();
    expect(f.target.ban).toHaveBeenCalledOnce();
  },
);
it("preserva uma advertência confirmada com a DM fechada", async () => {
  const f = setup();
  f.target.send.mockRejectedValue(Error());
  await f.send(2);
  expect(f.store.finish).toHaveBeenCalledWith(expect.anything(), "done", expect.any(Date));
  const row = f.store.begin.mock.calls[0]![0] as RecordAction;
  expect(summary(Locale.PortugueseBR, row)).toContain("válida até");
  expect(summary(Locale.PortugueseBR, { ...row, expiresAt: new Date(0) })).toContain("expirada");
});
it.each(profiles)(
  "simula o perfil %s com listas e exceções, sem mudar a configuração inicial",
  async (level) => {
    const f = setup("off");
    f.protection.roles = [roleId];
    const page = await f.section("progression");
    const choice = await f.act(page, "nav-profile", [level]);
    expect(choice.text).toContain("Simular e registrar");
    expect(f.save).not.toHaveBeenCalled();
    await f.act(choice.update, "confirm");
    const saved = f.save.mock.calls[0]![2] as typeof f.snapshot.automation;
    expect(saved.progression.mode).toBe("simulate");
    expect(saved.progression.steps.includes("ban")).toBe(level === "strict");
    expect(saved.protection.mode).toBe("simulate");
    expect(saved.protection.filters).toContain("words");
    expect(saved.protection.roles).toEqual([roleId]);
    expect(f.progression.mode).toBe("off");
  },
);
it("reduz filtros sem conteúdo e calcula permissões das ações habilitadas", () => {
  expect(preset("strict", defaults(), false).protection.filters).toEqual(["flood", "mentions"]);
  expect(required(["notice", "log"])).toBe(P.ManageMessages);
  expect(required(["warn", 10, "kick", "ban"])).toBe(
    P.ManageMessages | P.ModerateMembers | P.KickMembers | P.BanMembers,
  );
});
it("edita as seis posições, valida a duração e exige confirmação antes de ativar", async () => {
  const f = setup("simulate");
  const start = await f.section("progression");
  const edit = await f.act(start, "nav-edit");
  expect((await f.act(edit.update, "nav-index", ["6"])).reply).toHaveBeenCalledOnce();
  const sixth = await f.act(edit.update, "nav-index", ["5"]);
  expect((await f.act(sixth.update, "nav-step", ["999"])).reply).toHaveBeenCalledOnce();
  const changed = await f.act(sixth.update, "nav-step", ["30"]);
  const modal = await f.act(changed.update, "edit");
  const submit = (days: string) =>
    f.act(modal.showModal, "submit", [], {
      type: InteractionType.ModalSubmit,
      isFromMessage: () => true,
      fields: { getTextInputValue: () => days },
    });
  expect((await submit("366")).reply).toHaveBeenCalledOnce();
  const saved = await submit("14");
  const back = await f.act(saved.update, "nav-back");
  const active = await f.act(back.update, "nav-mode", ["active"]);
  expect(active.text).toContain("excluirá");
  expect(f.save).not.toHaveBeenCalled();
  await f.act(active.update, "confirm");
  expect(f.save).toHaveBeenCalledWith(
    guildId,
    7,
    expect.objectContaining({
      progression: { mode: "active", steps: ["notice", "warn", 10, 60, "kick", 30], days: 14 },
      protection: { ...f.protection, mode: "delete" },
    }),
  );
});
it.each(["member", "bot", "log", "revision"] as const)(
  "revalida a proteção na confirmação · %s",
  async (kind) => {
    const f = setup("simulate");
    const start = await f.section("progression");
    const active = await f.act(start, "nav-mode", ["active"]);
    if (kind === "member")
      f.member.permissions = new PermissionsBitField(P.ManageGuild | P.ManageMessages);
    if (kind === "bot") f.guild.members.me.permissions = none;
    if (kind === "log") f.channel.permissionsFor.mockReturnValue(admin);
    if (kind === "revision") f.save.mockResolvedValue(false);
    const result = await f.act(active.update, "confirm");
    if (kind === "revision") expect(result.text).toContain("Alguém");
    else expect(f.save).not.toHaveBeenCalled();
  },
);
it("apresenta o relatório privado e volta à central", async () => {
  const f = setup();
  f.strikes.stats.mockResolvedValue({
    events: [{ action: "raid", total: 3 }],
    actions: [{ action: "warn", total: 5 }],
    active: [{ simulated: true, total: 12, members: 8 }],
  });
  const report = await f.act(await f.section("progression"), "nav-report");
  expect(f.strikes.stats).toHaveBeenCalledWith(guildId, 30);
  expect(report.text).toContain("Advertência · 5");
  expect(report.text).toContain("raids · 3");
  expect(report.text).toContain("Membros · 8");
  expect((await f.act(report.editReply, "nav-back")).text).toContain("Central de proteção");
  expect(f.channel.send).not.toHaveBeenCalled();
});
it.each(["nav-guard", "nav-raid", "nav-back"])("navega da central para %s", async (action) => {
  const f = setup();
  expect((await f.act(await f.section("progression"), action)).update).toHaveBeenCalledOnce();
});
it("não transforma uma simulação em punição ao habilitar só a exclusão", async () => {
  const f = setup("simulate");
  const changed = await f.act(await f.section("protection"), "nav-mode", ["delete"]);
  expect(changed.text).toContain("desativa as punições");
  await f.act(changed.update, "confirm");
  expect(f.save.mock.calls[0]![2]).toMatchObject({ progression: { mode: "off" } });
});
it("impede edição dos filtros por quem não pode aplicar a política ativa", async () => {
  const f = setup();
  const changed = await f.act(await f.section("protection"), "nav-filters", ["links"]);
  f.member.permissions = new PermissionsBitField(P.ManageGuild | P.ManageMessages);
  await f.act(changed.update, "confirm");
  expect(f.save).not.toHaveBeenCalled();
});
