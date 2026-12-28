import { Events, InteractionType, PermissionsBitField, PermissionFlagsBits as P } from "discord.js";
import { expect, it, vi } from "vitest";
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
import type { ReactionPost } from "../../src/database/automation.ts";

const id = "666666666666666666";
const link = "https://discord.com/channels/" + guildId + "/" + channelId + "/" + id;
const custom = "<:game:777777777777777777>";
const post: ReactionPost = {
  channel: channelId,
  message: id,
  managed: false,
  title: "",
  pairs: [{ role: roleId, emoji: "🎮", seeded: true }],
};
function setup(posts: ReactionPost[] = []) {
  const f = fixture({ reactions: posts });
  const remove = vi.fn();
  const target = {
    id,
    react: vi.fn(),
    author: { id: "bot" },
    client: f.guild.client,
    delete: vi.fn(),
    reactions: { resolve: vi.fn().mockReturnValue({ users: { remove }, me: false }) },
  };
  f.channel.messages.fetch.mockResolvedValue(target);
  f.channel.send.mockResolvedValue(target);
  f.guild.emojis.cache.set("777777777777777777", {
    name: "game",
    available: true,
    toString: () => custom,
  });
  async function prepare(managed = false, roles = [roleId]) {
    const start = await f.section("reactions");
    const choose = await f.act(start, managed ? "nav-create" : "nav-existing");
    const channel = managed ? await f.act(choose.update, "nav-channel", [channelId]) : choose;
    const role = await f.act(channel.update, "nav-roles", roles);
    const form = await f.act(role.update, "edit");
    return (emojis = "🎮", url = link) =>
      f.act(form.showModal, "submit", [], {
        type: InteractionType.ModalSubmit,
        isFromMessage: () => true,
        fields: {
          getTextInputValue: (key: string) =>
            key === "emojis" ? emojis : key === "link" ? url : "Jogos",
        },
      });
  }
  return { ...f, prepare, remove, target };
}

it.each([true, false])(
  "confirma separadamente mensagem nova ou existente (%s)",
  async (managed) => {
    const f = setup();
    const submit = await f.prepare(managed, [roleId, other]);
    const preview = await submit("🎮 :game:");
    expect(preview.text).toContain("🎮  ·  <@&" + roleId + ">");
    expect(preview.text).toContain(custom + "  ·  <@&" + other + ">");
    expect(f.channel.send).not.toHaveBeenCalled();
    expect(f.target.react).not.toHaveBeenCalled();
    expect(f.save).not.toHaveBeenCalled();
    const result = await f.act(preview.update, "confirm");
    expect(result.text).toContain(link);
    expect(f.channel.send).toHaveBeenCalledTimes(managed ? 1 : 0);
    expect(f.channel.messages.fetch).toHaveBeenCalledTimes(managed ? 0 : 1);
    if (managed)
      expect(f.channel.send).toHaveBeenCalledWith({
        content: expect.stringContaining("## Jogos") as unknown,
        allowedMentions: { parse: [] },
      });
    expect(f.target.react.mock.calls).toEqual([["🎮"], [custom]]);
    expect(f.save).toHaveBeenCalledWith(guildId, 7, {
      reactions: [
        {
          ...post,
          managed,
          title: managed ? "Jogos" : "",
          pairs: [...post.pairs, { role: other, emoji: custom, seeded: true }],
        },
      ],
    });
  },
);
it("recusa links externos, emojis inválidos ou duplicados e exige pares completos", async () => {
  const f = setup();
  const submit = await f.prepare();
  for (const bad of ["texto", "🎮 🎮", ":missing:", "❤ ❤️"])
    expect((await submit(bad)).text).toContain("emojis diferentes");
  for (const url of [link.replace(guildId, actorId), "https://example.com"])
    expect((await submit("🎵", url)).text).toContain("link");
  const mismatch = await submit("🎮 " + custom);
  expect(mismatch.text).toContain("quantidade de emojis");
  expect(mismatch.text).not.toContain(":confirm");
  const back = await f.act(mismatch.update, "nav-back");
  expect((await f.act(back.update, "nav-home")).text).toContain("Cargos por reação");
  expect(f.save).not.toHaveBeenCalled();
});

it.each(["role", "permission", "channel", "duplicate", "stale", "failed", "conflict", "owned"])(
  "revalida e desfaz efeitos parciais (%s)",
  async (mode) => {
    const f = setup(mode === "duplicate" ? [post] : []);
    const submit = await f.prepare(
      mode === "conflict",
      mode === "failed" ? [roleId, other] : [roleId],
    );
    const preview = await submit(mode === "failed" ? "🎮 📚" : "🎮");
    if (mode === "permission") f.member.permissions = none;
    if (mode === "role") f.role.permissions = admin;
    if (mode === "channel") f.channel.permissionsFor.mockReturnValue(none);
    if (mode === "stale") f.read.mockResolvedValue({ revision: 8 });
    if (mode === "failed")
      f.target.react.mockResolvedValueOnce(true).mockRejectedValueOnce(Error());
    if (mode === "conflict") f.save.mockResolvedValue(false);
    if (mode === "owned") f.target.reactions.resolve.mockReturnValue({ me: true });
    const result = await f.act(preview.update, "confirm");
    if (mode === "owned") {
      expect(result.text).toContain("salvas");
      expect(f.target.react).not.toHaveBeenCalled();
    } else if (mode === "conflict") expect(f.target.delete).toHaveBeenCalledOnce();
    else {
      expect(f.save).not.toHaveBeenCalled();
      if (mode === "failed") expect(f.remove).toHaveBeenCalledWith("bot");
      else expect(f.target.react).not.toHaveBeenCalled();
    }
  },
);
it.each(["generated", "existing", "conflict", "gone"])(
  "desativa com segurança (%s)",
  async (mode) => {
    const managed = mode === "generated";
    const f = setup([{ ...post, managed }]);
    const manage = await f.act(await f.section("reactions"), "nav-post", [id]);
    if (mode === "conflict") f.save.mockResolvedValue(false);
    if (mode === "gone") f.channel.messages.fetch.mockRejectedValue(Error());
    const done = await f.act(manage.update, "confirm");
    expect(f.save).toHaveBeenCalledWith(guildId, 7, { reactions: [] });
    expect(f.grants.clear).toHaveBeenCalledTimes(mode === "conflict" ? 0 : 1);
    expect(f.target.delete).toHaveBeenCalledTimes(managed ? 1 : 0);
    expect(f.remove).toHaveBeenCalledTimes(mode === "existing" ? 1 : 0);
    if (mode === "gone") expect(done.text).toContain("limpeza");
  },
);
it("limita mensagens e verifica as permissões do painel", async () => {
  const f = setup(
    Array.from({ length: 20 }, (_, i) => ({ ...post, message: String(BigInt(id) + BigInt(i)) })),
  );
  const menu = await f.section("reactions");
  expect(JSON.stringify(menu.mock.calls)).toContain("limite");
  const denied = await f.act(menu, "nav-post", [id], {
    memberPermissions: new PermissionsBitField(P.ManageGuild),
  });
  expect(denied.text).toContain("permiss");
  const selected = await f.act(menu, "nav-post", [id]);
  expect((await f.act(selected.update, "nav-back")).text).toContain("limite");
});

const flush = () => new Promise((resolve) => setImmediate(resolve));
it.each([
  "normal",
  "custom",
  "rapid",
  "held",
  "bot",
  "pending",
  "other",
  "denied",
  "untracked",
  "failure",
  "partial",
])("processa reações e protege cargos anteriores (%s)", async (mode) => {
  const emoji = mode === "custom" ? custom : "❤️";
  const f = setup([{ ...post, pairs: [{ role: roleId, emoji }] }]);
  const reaction = {
    message: { id: mode === "other" ? other : id, guild: f.guild, channelId },
    emoji: { id: mode === "custom" ? "777777777777777777" : null, name: "❤" },
  };
  const user = { id: actorId, bot: mode === "bot" };
  if (mode === "held") f.roles.cache.set(roleId, f.role);
  if (["held", "untracked"].includes(mode)) f.grants.take.mockResolvedValue(false);
  if (mode === "pending") f.member.pending = true;
  if (mode === "denied") f.role.permissions = admin;
  if (mode === "failure") f.roles.remove.mockRejectedValue(Error());
  if (mode === "partial") f.member.user.bot = true;
  if (mode !== "untracked") f.emitter.emit(Events.MessageReactionAdd, reaction, user);
  if (mode !== "rapid") await flush();
  f.emitter.emit(Events.MessageReactionRemove, reaction, user);
  await flush();
  const enabled = ["normal", "custom", "rapid", "failure"].includes(mode);
  expect(f.roles.add).toHaveBeenCalledTimes(enabled ? 1 : 0);
  expect(f.roles.remove).toHaveBeenCalledTimes(enabled ? 1 : 0);
  if (enabled) {
    const grant = { guildId, messageId: id, userId: actorId, roleId };
    expect(f.grants.add).toHaveBeenCalledWith(grant);
    expect(f.grants.take).toHaveBeenCalledWith(grant);
    expect(f.roles.add).toHaveBeenCalledBefore(f.roles.remove);
    expect(f.grants.add).toHaveBeenCalledTimes(mode === "failure" ? 2 : 1);
  }
});

it("descarta a concessão após moderação ou saída do servidor", async () => {
  const f = setup([post]);
  const before = { ...f.member, roles: { cache: new Map([[roleId, f.role]]) } };
  f.emitter.emit(Events.GuildMemberUpdate, before, f.member);
  await flush();
  expect(f.grants.forget).toHaveBeenCalledWith(guildId, actorId, [roleId]);
  f.emitter.emit(Events.GuildMemberRemove, f.member);
  await flush();
  expect(f.grants.forget).toHaveBeenCalledWith(guildId, actorId, undefined);
});

it("reverte o cargo se não conseguir registrar a concessão", async () => {
  const f = setup([post]);
  f.grants.add.mockRejectedValue(Error());
  const reaction = { message: { id, guild: f.guild, channelId }, emoji: { name: "🎮" } };
  f.emitter.emit(Events.MessageReactionAdd, reaction, { id: actorId });
  await flush();
  expect(f.roles.add).toHaveBeenCalledWith(roleId);
  expect(f.roles.remove).toHaveBeenCalledWith(roleId);
  expect(f.log).toHaveBeenCalledWith(
    "event.failed",
    expect.objectContaining({ event: Events.MessageReactionAdd }),
  );
});
