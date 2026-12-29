import { MessageFlags, PermissionFlagsBits as P, PermissionsBitField } from "discord.js";
import { it, expect, vi } from "vitest";
import { registry } from "../../src/commands/registry.ts";
import { ping } from "../../src/commands/ping.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import type { ModerationAction } from "../../src/interactions/permissions.ts";
import { i18n } from "../../src/i18n/index.ts";
import { request } from "../request.ts";

const actorId = "111111111111111111";
const botId = "222222222222222222";
const targetId = "333333333333333333";
const ownerId = "444444444444444444";
const guildId = "555555555555555555";

function member(id: string, position: number) {
  return {
    id,
    guild: { id: guildId },
    permissions: new PermissionsBitField(),
    roles: {
      highest: {
        position,
        comparePositionTo: (other: { position: number }) => position - other.position,
      },
    },
  };
}

function scenario(action: ModerationAction = "ban", id: string | null = targetId) {
  const actor = member(actorId, 5);
  const bot = member(botId, 4);
  const target = member(targetId, 2);
  const fetch = vi.fn().mockResolvedValue(target);
  const fetchMe = vi.fn().mockResolvedValue(bot);
  const guild = { id: guildId, ownerId, members: { fetch, fetchMe } };
  const deferReply = vi.fn(() => {
    Object.assign(input, { deferred: true, ephemeral: true });
  });
  const { input, reply, editReply } = request({
    guildId,
    guild,
    member: actor,
    user: { id: actorId },
    client: { user: { id: botId } },
    deferReply,
    memberPermissions: new PermissionsBitField(P.Administrator),
    appPermissions: new PermissionsBitField(P.Administrator),
  });
  const execute = vi.fn(),
    log = vi.fn();
  const resolve = vi.fn(() => id);
  const registered = registry([
    { data: ping, cooldownMs: 5000, moderation: { action, targetId: resolve, execute } },
  ]);
  const dispatch = dispatcher(log, registered);
  return {
    dispatch,
    run: () => dispatch(input),
    input,
    reply,
    editReply,
    deferReply,
    resolve,
    execute,
    log,
    guild,
    actor,
    target,
    bot,
    fetch,
    fetchMe,
  };
}

it.each([
  ["ban", P.BanMembers],
  ["kick", P.KickMembers],
  ["timeout", P.ModerateMembers],
  ["nickname", P.ManageNicknames],
] as const)(
  "confere as permissões de ambos antes de resolver o alvo de %s",
  async (action, permission) => {
    const { input, run, reply, resolve, execute, fetch, fetchMe, deferReply, target } =
      scenario(action);
    const empty = new PermissionsBitField(),
      required = new PermissionsBitField(permission);
    Object.assign(input, { memberPermissions: empty, appPermissions: required });
    await run();
    expect(reply).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: "Você não tem as permissões necessárias para esta ação.",
      }),
    );
    Object.assign(input, { memberPermissions: required, appPermissions: empty });
    await run();
    expect(reply).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: "O Fernn não tem as permissões necessárias para esta ação.",
      }),
    );
    expect(resolve).not.toHaveBeenCalled();
    Object.assign(input, { appPermissions: required });
    await run();
    expect(deferReply).toHaveBeenCalledExactlyOnceWith({ flags: MessageFlags.Ephemeral });
    expect(deferReply).toHaveBeenCalledBefore(fetch);
    expect(fetch).toHaveBeenCalledExactlyOnceWith({ user: targetId, force: true });
    expect(fetchMe).toHaveBeenCalledExactlyOnceWith({ force: true });
    expect(execute).toHaveBeenCalledExactlyOnceWith(input, undefined, target);
  },
);

it.each([
  [null, "targetUnavailable"],
  ["not-an-id", "targetUnavailable"],
  [ownerId, "cannotModerateOwner"],
  [actorId, "cannotModerateSelf"],
  [botId, "cannotModerateFernn"],
] as const)("protege o alvo %s antes de consultar o Discord", async (id, key) => {
  const { run, fetch, execute, reply } = scenario("kick", id);
  await run();
  expect(reply).toHaveBeenCalledExactlyOnceWith({
    content: i18n.t(key, { lng: "pt-BR" }),
    flags: MessageFlags.Ephemeral,
  });
  expect(execute).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  [2, 8, "memberHierarchy"],
  [1, 8, "memberHierarchy"],
  [5, 2, "botHierarchy"],
  [5, 1, "botHierarchy"],
] as const)("exige que os dois cargos superem o alvo (%s, %s)", async (actorRank, botRank, key) => {
  const { run, input, fetchMe, editReply, execute } = scenario();
  Object.assign(input, { member: member(actorId, actorRank) });
  fetchMe.mockResolvedValue(member(botId, botRank));
  await run();
  expect(editReply).toHaveBeenCalledExactlyOnceWith({ content: i18n.t(key, { lng: "pt-BR" }) });
  expect(execute).not.toHaveBeenCalled();
});

it.each([1, 4])(
  "o dono pode superar a própria hierarquia, mas respeita o cargo do bot (%s)",
  async (rank) => {
    const { run, input, guild, fetchMe, execute } = scenario();
    guild.ownerId = actorId;
    Object.assign(input, { member: member(actorId, 1) });
    fetchMe.mockResolvedValue(member(botId, rank));
    await run();
    expect(execute).toHaveBeenCalledTimes(rank > 2 ? 1 : 0);
  },
);

it("impede castigo de administradores mesmo com cargo inferior", async () => {
  const { run, target, execute, editReply } = scenario("timeout");
  target.permissions.add(P.Administrator);
  await run();
  expect(execute).not.toHaveBeenCalled();
  expect(editReply).toHaveBeenCalledWith({
    content: "Você não pode aplicar um castigo a um administrador.",
  });
});

it.each(["missing", "different", "actor", "unknown", "error"])(
  "falha com segurança quando não consegue verificar o membro (%s)",
  async (state) => {
    const { run, fetch, execute, reply, editReply, input, target, log } = scenario();
    if (state === "missing") Object.assign(input, { guild: null });
    if (state === "different") target.guild.id = "other";
    if (state === "actor") Object.assign(input, { member: { roles: [] } });
    if (state === "unknown")
      fetch.mockRejectedValue(Object.assign(new Error("private"), { code: 10007 }));
    if (state === "error") fetch.mockRejectedValue(new Error("private"));
    await run();
    expect(execute).not.toHaveBeenCalled();
    expect([...reply.mock.calls, ...editReply.mock.calls]).toHaveLength(1);
    if (state === "error") {
      expect(editReply).toHaveBeenCalledWith({ content: "Algo deu errado. Tente novamente." });
      expect(log).toHaveBeenCalledWith("command.failed", { command: "ping", error: "Error" });
    } else if (state === "actor")
      expect(reply).toHaveBeenCalledWith(
        expect.objectContaining({ content: "Você não pode usar esta ação." }),
      );
    else
      expect([...reply.mock.calls, ...editReply.mock.calls][0]).toEqual([
        expect.objectContaining({ content: "Não consegui verificar esse membro no servidor." }),
      ]);
  },
);

it("recusa por hierarquia sem consumir a cota e evita consultar o Discord durante o cooldown", async () => {
  const { run, input, execute, fetch, fetchMe, editReply, reply } = scenario();
  fetchMe.mockResolvedValueOnce(member(botId, 1));
  await run();
  expect(execute).not.toHaveBeenCalled();
  const next = () => Object.assign(input, { deferred: false, ephemeral: null, id: "next" });
  next();
  await run();
  expect(execute).toHaveBeenCalledOnce();
  expect(editReply).toHaveBeenCalledOnce();
  next();
  await run();
  expect(reply).toHaveBeenCalledWith(
    expect.objectContaining({ content: "Aguarde 5 s para tentar novamente." }),
  );
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("reserva uma única execução quando duas consultas terminam juntas", async () => {
  const { run, dispatch, execute, editReply, fetch } = scenario();
  const other = scenario();
  Object.assign(other.input, { id: "second" });
  await Promise.all([run(), dispatch(other.input)]);
  expect(fetch).toHaveBeenCalledOnce();
  expect(other.fetch).toHaveBeenCalledOnce();
  expect(execute).toHaveBeenCalledOnce();
  expect([...editReply.mock.calls, ...other.editReply.mock.calls]).toEqual([
    [{ content: "Aguarde 5 s para tentar novamente." }],
  ]);
});
