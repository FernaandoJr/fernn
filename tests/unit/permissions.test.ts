import {
  ApplicationCommandType,
  ComponentType,
  ContextMenuCommandBuilder,
  InteractionType,
  MessageFlags,
  PermissionFlagsBits as P,
  PermissionsBitField,
  SlashCommandBuilder,
} from "discord.js";
import { it, expect, vi } from "vitest";
import { readConfig } from "../../src/config.ts";
import { registry } from "../../src/commands/registry.ts";
import { ping } from "../../src/commands/ping.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import { componentRoutes } from "../../src/interactions/routes.ts";
import type { Access } from "../../src/interactions/permissions.ts";
import { i18n } from "../../src/i18n/index.ts";
import { request } from "../request.ts";

const user = "111111111111111111";
const other = "222222222222222222";
const admin = new PermissionsBitField(P.Administrator);

it("lê a lista de desenvolvedores sem conceder acesso por padrão", () => {
  const env = { DISCORD_TOKEN: "fake", DISCORD_CLIENT_ID: user };
  expect(readConfig({ ...env, DISCORD_DEVELOPER_IDS: "  " }).developerIds).toBeUndefined();
  expect(readConfig({ ...env, DISCORD_DEVELOPER_IDS: user + ", " + other }).developerIds).toEqual([
    user,
    other,
  ]);
  for (const list of [user + ",", "someone", "," + other]) {
    expect(() => readConfig({ ...env, DISCORD_DEVELOPER_IDS: list })).toThrow(
      /DISCORD_DEVELOPER_IDS/,
    );
  }
});

function restricted(access: Access, developers: readonly string[] = []) {
  const execute = vi.fn(),
    validate = vi.fn().mockReturnValue(true);
  const registered = registry([{ data: ping, access, execute, validate, cooldownMs: 5000 }]);
  const dispatch = dispatcher(vi.fn(), registered, undefined, developers);
  return { execute, validate, dispatch };
}

it.each([
  [{ guildOnly: true }, { guildId: null }, "guildOnly"],
  [{ guildIds: ["another"] }, {}, "guildRestricted"],
  [{ channelIds: ["other"] }, { channelId: "here" }, "channelRestricted"],
  [{ roleIds: ["staff"] }, { member: null }, "roleRequired"],
  [{ roleIds: [] }, { member: { roles: ["staff"] } }, "roleRequired"],
  [{ developerOnly: true }, { user: { id: user }, memberPermissions: admin }, "developerOnly"],
  [{ memberPermissions: P.BanMembers }, { memberPermissions: null }, "missingMemberPermissions"],
  [
    { memberPermissions: P.BanMembers | P.KickMembers },
    { memberPermissions: new PermissionsBitField(P.BanMembers) },
    "missingMemberPermissions",
  ],
  [
    { botPermissions: P.ManageMessages },
    { appPermissions: new PermissionsBitField() },
    "missingBotPermissions",
  ],
] as const)("bloqueia %s antes da validação e da execução", async (access, fields, key) => {
  const { execute, validate, dispatch } = restricted(access);
  const { input, reply } = request(fields);
  await dispatch(input);
  expect(validate).not.toHaveBeenCalled();
  expect(execute).not.toHaveBeenCalled();
  expect(reply).toHaveBeenCalledExactlyOnceWith({
    content: i18n.t(key, { lng: "pt-BR" }),
    flags: MessageFlags.Ephemeral,
  });
});

it.each([["staff"], { cache: new Map([["staff", {}]]) }])(
  "combina todos os requisitos com cargos recebidos do Discord %#",
  async (roles) => {
    const { dispatch, execute } = restricted(
      {
        guildIds: ["guild"],
        channelIds: ["chat"],
        roleIds: ["mod", "staff"],
        developerOnly: true,
        memberPermissions: P.KickMembers | P.BanMembers,
        botPermissions: P.ManageMessages,
      },
      [other, user],
    );
    const fields = {
      user: { id: user },
      channelId: "chat",
      member: { roles },
      memberPermissions: admin,
      appPermissions: new PermissionsBitField(P.ManageMessages),
    };
    const denied = request({ ...fields, channelId: "outside", locale: "es-419" });
    await dispatch(denied.input);
    expect(denied.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: "Esta acción no está disponible en este canal." }),
    );
    const valid = request(fields);
    await dispatch(valid.input);
    expect(execute).toHaveBeenCalledExactlyOnceWith(valid.input, undefined);
  },
);

it("não concede acesso de desenvolvedor a outro usuário, mesmo em DM", async () => {
  const { dispatch, execute } = restricted({ developerOnly: true }, [other]);
  const { input, reply } = request({ guildId: null, user: { id: user }, locale: "en-GB" });
  await dispatch(input);
  expect(reply).toHaveBeenCalledWith(
    expect.objectContaining({ content: "Only Fernn developers can use this action." }),
  );
  expect(execute).not.toHaveBeenCalled();
});

it("nega o ping em mensagens diretas mesmo se chegar fora do contexto registrado", async () => {
  const { input, reply } = request({ guildId: null });
  await dispatcher(vi.fn())(input);
  expect(reply).toHaveBeenCalledWith({
    content: "Use esta ação em um servidor.",
    flags: MessageFlags.Ephemeral,
  });
});

it("esconde sugestões e só chama os provedores de autocomplete autorizados", async () => {
  const data = new SlashCommandBuilder()
    .setName("search")
    .setDescription("Search")
    .addSubcommand((sub) =>
      sub
        .setName("users")
        .setDescription("Users")
        .addStringOption((opt) => opt.setName("name").setDescription("Name").setAutocomplete(true)),
    );
  const validateAutocomplete = vi.fn().mockReturnValue(true);
  const choices = [{ name: "Result", value: "id" }];
  const suggest = vi.fn().mockReturnValue(choices);
  const dispatch = dispatcher(
    vi.fn(),
    registry([
      {
        data,
        subcommands: {
          users: {
            access: { developerOnly: true },
            validateAutocomplete,
            autocomplete: { name: suggest },
            execute: vi.fn(),
          },
        },
      },
    ]),
    undefined,
    [user],
  );
  for (const id of [other, user]) {
    const { input, respond } = request({
      type: InteractionType.ApplicationCommandAutocomplete,
      commandName: "search",
      user: { id },
      options: {
        getSubcommandGroup: () => null,
        getSubcommand: () => "users",
        getFocused: () => ({ name: "name" }),
      },
    });
    await dispatch(input);
    expect(respond).toHaveBeenCalledExactlyOnceWith(id === user ? choices : []);
  }
  expect(validateAutocomplete).toHaveBeenCalledOnce();
  expect(suggest).toHaveBeenCalledOnce();
});

it("repete a autorização em menus de contexto, botões, seletores e modais", async () => {
  const execute = vi.fn();
  const action = { id: "open", access: { roleIds: ["staff"] }, execute };
  const data = new ContextMenuCommandBuilder().setName("open").setType(ApplicationCommandType.User);
  const dispatch = dispatcher(
    vi.fn(),
    registry([{ kind: "user", data, ...action }]),
    componentRoutes({
      button: [action],
      select: [action],
      modal: [action],
      menu: [action],
    }),
  );
  for (const fields of [
    { commandName: "open", commandType: ApplicationCommandType.User },
    { type: InteractionType.MessageComponent, componentType: ComponentType.Button },
    { type: InteractionType.MessageComponent, componentType: ComponentType.StringSelect },
    { type: InteractionType.MessageComponent, componentType: ComponentType.MenuActionItem },
    { type: InteractionType.ModalSubmit },
  ]) {
    const { input, reply } = request({
      ...fields,
      customId: "open:staff",
      member: { roles: ["other"] },
    });
    await dispatch(input);
    expect(reply).toHaveBeenCalledExactlyOnceWith({
      content: "Você precisa de um dos cargos autorizados para usar esta ação.",
      flags: MessageFlags.Ephemeral,
    });
  }
  expect(execute).not.toHaveBeenCalled();
});
