import {
  ChannelType,
  Collection,
  ApplicationCommandType,
  ComponentType,
  InteractionContextType,
  Locale,
  MessageFlags,
  PermissionFlagsBits as P,
  PermissionsBitField,
  UserFlags,
  UserFlagsBitField,
} from "discord.js";
import { afterEach, it, expect, vi } from "vitest";
import { commands, createRegistry } from "../../src/commands/registry.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import { currentPreferences, interactionLanguage, loadPreferences } from "../../src/i18n/index.ts";
import type { Services } from "../../src/database/session.ts";
import { request, click, control } from "../request.ts";

const manage = new PermissionsBitField(P.ManageGuild);
const privateCard = MessageFlags.Ephemeral | MessageFlags.IsComponentsV2;
const globalUrl = "https://cdn.discordapp.com/avatars/1/a.png";
const localUrl = "https://cdn.discordapp.com/guilds/2/users/1/avatars/a.png";
const person = {
  id: "user",
  username: "a_b",
  createdTimestamp: 100000,
  displayAvatarURL: () => globalUrl,
  flags: new UserFlagsBitField(UserFlags.Staff),
};
function fixture(services: Services = {}) {
  const log = vi.fn();
  services.automation ??= {
    invalidate: vi.fn(),
    read: vi.fn().mockResolvedValue({ automation: {}, revision: 0, logChannelId: null }),
    save: vi.fn(),
    banner: vi.fn(),
    grants: { add: vi.fn(), take: vi.fn(), forget: vi.fn(), clear: vi.fn() },
  };
  const { registered, routes } = createRegistry(log, new Map([["discordstaff", "100"]]), services);
  const dispatch = dispatcher(log, registered, routes);
  async function run(
    commandName: string,
    fields: Record<string, unknown> = {},
    options: Record<string, unknown> = {},
  ) {
    const deferReply = vi.fn(() => {
      Object.assign(data.input, { deferred: true, ephemeral: true });
    });
    const data = request({
      commandName,
      channelId: "channel",
      ...(commandName === "settings" ? { guild: { id: "guild", name: "Fernn" } } : {}),
      user: person,
      deferReply,
      options: {
        getSubcommandGroup: () => null,
        getSubcommand: () => null,
        getUser: () => null,
        getChannel: () => null,
        getBoolean: () => null,
        getRole: () => ({ id: "role" }),
        ...options,
      },
      ...fields,
    });
    data.reply.mockResolvedValue({ resource: { message: { id: "m" } } });
    data.editReply.mockResolvedValue({ id: "m" });
    await dispatch(data.input);
    return { ...data, deferReply, text: JSON.stringify(data.reply.mock.calls) };
  }
  async function pick(reply: ReturnType<typeof request>["reply"], value: string) {
    const next = click(control(reply, "pick"), {
      componentType: ComponentType.StringSelect,
      values: [value],
      memberPermissions: manage,
    });
    await dispatch(next.input);
    return next.update;
  }
  async function settingsLanguage() {
    const opened = await run("settings", { memberPermissions: manage });
    const select = click(control(opened.editReply, "nav-page"), {
      componentType: ComponentType.StringSelect,
      values: ["language"],
      memberPermissions: manage,
    });
    await dispatch(select.input);
    return select.update;
  }
  async function confirm(reply: ReturnType<typeof request>["reply"], admin = false) {
    const action = click(control(reply, "confirm"), { memberPermissions: admin ? manage : null });
    await dispatch(action.input);
    return JSON.stringify([action.editReply.mock.calls, action.reply.mock.calls]);
  }
  return { run, dispatch, pick, confirm, log, settingsLanguage };
}
afterEach(() => loadPreferences({ users: new Map(), guilds: new Map() }));

it("limita os comandos globais aos servidores e traduz opções e descrições", () => {
  expect(commands.payload).toHaveLength(30);
  for (const data of commands.payload) {
    expect(data.contexts).toEqual([InteractionContextType.Guild]);
    if (!("description" in data)) throw Error();
    for (const locale of [Locale.PortugueseBR, Locale.SpanishES, Locale.SpanishLATAM]) {
      expect(data.description_localizations?.[locale]).toBeTruthy();
      for (const option of data.options ?? []) {
        expect(option.name_localizations?.[locale]).toBeTruthy();
        expect(option.description_localizations?.[locale]).toBeTruthy();
      }
    }
  }
  expect(commands.payload.find((x) => x.name === "settings")?.default_member_permissions).toBe(
    String(P.ManageGuild),
  );
});
it("aplica o idioma pessoal na confirmação, reabre na preferência salva e permite voltar ao Discord", async () => {
  const store = { setUserLanguage: vi.fn(), setGuildLanguage: vi.fn() };
  const first = fixture({ store });
  const { reply } = await first.run("language");
  const selection = await first.pick(reply, "3");
  expect(store.setUserLanguage).not.toHaveBeenCalled();
  expect(await first.confirm(selection)).toContain("Tu idioma");
  expect(store.setUserLanguage).toHaveBeenCalledWith("user", "es-ES");
  expect(interactionLanguage({ locale: "pt-BR", user: person })).toBe("es-ES");
  const second = fixture({ store });
  const reopened = await second.run("language");
  expect(reopened.text).toContain("español");
  expect(await second.confirm(await second.pick(reopened.reply, "0"))).toContain(
    "Agora as respostas",
  );
  expect(store.setUserLanguage).toHaveBeenLastCalledWith("user", null);
  expect(currentPreferences().users.size).toBe(0);
  expect(store.setGuildLanguage).not.toHaveBeenCalled();
});

it("verifica Gerenciar servidor ao abrir e novamente ao confirmar", async () => {
  const store = { setUserLanguage: vi.fn(), setGuildLanguage: vi.fn() };
  const { settingsLanguage, pick, confirm } = fixture({ store });
  expect((await fixture().run("settings")).text).toContain("permiss");
  const opened = await settingsLanguage();
  expect(await confirm(await pick(opened, "2"))).toContain("permiss");
  expect(store.setGuildLanguage).not.toHaveBeenCalled();
});
it("salva o idioma do servidor, respeita a preferência pessoal e restaura o padrão", async () => {
  const store = { setUserLanguage: vi.fn(), setGuildLanguage: vi.fn().mockResolvedValue(true) };
  for (const choice of ["2", "0"]) {
    const { settingsLanguage, pick, confirm } = fixture({ store });
    const opened = await settingsLanguage();
    expect(await confirm(await pick(opened, choice), true)).toContain(
      "Idioma do servidor definido",
    );
    expect(store.setGuildLanguage).toHaveBeenLastCalledWith(
      "guild",
      choice === "2" ? "pt-BR" : null,
    );
    expect(interactionLanguage({ locale: "fr", guildId: "guild" })).toBe(
      choice === "2" ? "pt-BR" : "en-US",
    );
    expect(interactionLanguage({ locale: "es", guildId: "guild" })).toBe("es-ES");
  }
  expect(store.setUserLanguage).not.toHaveBeenCalled();
});

it.each(["absent", "missing", "error"])(
  "não altera o cache se não puder salvar (%s)",
  async (failure) => {
    const store = { setUserLanguage: vi.fn(), setGuildLanguage: vi.fn().mockResolvedValue(false) };
    if (failure === "error") store.setGuildLanguage.mockRejectedValue(new Error("database"));
    const { settingsLanguage, pick, confirm } = fixture(failure === "absent" ? {} : { store });
    const reply = await settingsLanguage();
    expect(await confirm(await pick(reply, "3"), true)).toContain("Não consegui salvar");
    expect(currentPreferences().guilds.size).toBe(0);
  },
);

it.each([true, false])("filtra a ajuda por permissão e fecha a consulta (%s)", async (admin) => {
  const { run, dispatch, pick } = fixture();
  const { reply, text } = await run("help", { memberPermissions: admin ? manage : null });
  expect(text).toContain("/idioma");
  expect(text).not.toContain(":confirm");
  const forged = click(control(reply, "cancel").replace(":cancel", ":confirm"));
  await dispatch(forged.input);
  expect(forged.reply).toHaveBeenCalledOnce();
  const page = await pick(reply, "1");
  expect(JSON.stringify(page.mock.calls).includes("/configuracoes")).toBe(admin);
  const last = await pick(page, "2");
  expect(JSON.stringify(last.mock.calls)).toContain("/ping");
  const end = click(control(last, "cancel"));
  await dispatch(end.input);
  expect(JSON.stringify(end.update.mock.calls)).toContain("Painel fechado");
});

it("exibe avatar global e permite consultar o do servidor quando existe", async () => {
  const alone = await fixture().run("avatar");
  expect(alone.text).toContain(globalUrl);
  expect(alone.text).not.toContain(":next");
  const { run, dispatch } = fixture();
  const { reply } = await run(
    "avatar",
    {},
    {
      getUser: () => ({ ...person, id: "other" }),
      getMember: () => ({ joinedTimestamp: null, avatarURL: () => localUrl }),
    },
  );
  const next = click(control(reply, "next"));
  await dispatch(next.input);
  expect(JSON.stringify(next.update.mock.calls)).toContain(localUrl);
});
it.each([globalUrl, null])(
  "busca o banner atualizado depois de reservar a resposta privada (%s)",
  async (url) => {
    const fetch = vi.fn().mockResolvedValue({ ...person, bannerURL: () => url });
    const { deferReply, editReply } = await fixture().run("banner", {
      client: { users: { fetch } },
    });
    expect(deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
    expect(deferReply).toHaveBeenCalledBefore(fetch);
    expect(fetch).toHaveBeenCalledWith(person.id, { force: true });
    expect(JSON.stringify(editReply.mock.calls)).toContain(url ?? "não tem banner");
  },
);
it("limita a lista aos 12 cargos mais altos, exibe insígnias e bloqueia menções", async () => {
  const roles = Array.from({ length: 15 }, (_, position) => ({ id: String(position), position }));
  const member = {
    joinedTimestamp: 500000,
    roles: { cache: [...roles, { id: "guild", position: 0 }] },
  };
  const { text, reply } = await fixture().run("userinfo", { member });
  expect(text).toContain("<:discordstaff:100>");
  expect(text).toContain("<@&14>");
  expect(text).not.toContain("<@&2>");
  expect(text).toContain("e mais 3");
  expect(reply).toHaveBeenCalledWith(
    expect.objectContaining({ flags: privateCard, allowedMentions: { parse: [] } }),
  );
  const other = await fixture().run("userinfo", { user: { ...person, flags: null } });
  expect(other.text).not.toContain("Insígnias");
});
it("mostra os dados do servidor e consulta apenas cargos conhecidos", async () => {
  const role = {
    id: "role",
    name: "@everyone",
    createdTimestamp: 100000,
    hexColor: "#123456",
    position: 3,
  };
  const guild = {
    id: "guild",
    name: "Fernn",
    roles: { cache: new Map([[role.id, role]]) },
    createdTimestamp: 100000,
    ownerId: "owner",
    memberCount: 10000,
  };
  const { run } = fixture();
  expect((await run("serverinfo", { guild })).text).toContain("10.000");
  const result = await run("roleinfo", { guild });
  expect(result.text).toContain("#123456");
  expect(result.text).not.toContain("@everyone");
  expect((await fixture().run("roleinfo")).text).toContain("não está disponível");
});
it("informa latência e tempo de atividade acima de um dia", async () => {
  const client = {
    ws: { ping: 45 },
    guilds: { cache: { size: 3 } },
    uptime: 90061000,
    readyTimestamp: 100000,
  };
  const { run } = fixture();
  expect((await run("botinfo", { client })).text).toContain("45 ms");
  expect((await run("uptime", { client })).text).toContain("25:01:01");
});
it.each([
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildForum,
  ChannelType.GuildMedia,
  ChannelType.GuildCategory,
  ChannelType.GuildStageVoice,
  ChannelType.GuildVoice,
  ChannelType.PublicThread,
  ChannelType.PrivateThread,
])("consulta um canal visível de tipo %i", async (type) => {
  const channel = {
    id: "channel",
    type,
    name: "canal-visivel",
    createdTimestamp: 100000,
    permissionsFor: () => new PermissionsBitField(P.ViewChannel | P.ManageThreads),
  };
  const guild = {
    channels: { cache: new Map([[channel.id, channel]]) },
    members: { me: { id: "bot" } },
  };
  expect((await fixture().run("channelinfo", { guild, member: { guild } })).text).toContain(
    "canal-visivel",
  );
});
it.each(["user", "bot", "thread"])("oculta dados sem acesso confirmado (%s)", async (denied) => {
  const channel = {
    id: "other",
    name: "segredo",
    type: ChannelType.PrivateThread,
    members: { cache: new Map() },
    permissionsFor: ({ id }: { id: string }) =>
      new PermissionsBitField(
        id === denied ? 0n : denied === "thread" ? P.ViewChannel : P.ViewChannel | P.ManageThreads,
      ),
  };
  const guild = {
    channels: { cache: new Map([[channel.id, channel]]) },
    members: { me: { id: "bot" } },
  };
  const { text } = await fixture().run(
    "channelinfo",
    { guild, member: { guild, id: "user" } },
    { getChannel: () => channel },
  );
  expect(text).not.toContain("segredo");
  expect(text).toContain("verificar o acesso");
});

it("lista na ajuda somente as ações da equipe permitidas ao moderador", async () => {
  const { run, pick } = fixture();
  const { reply } = await run("help", {
    memberPermissions: new PermissionsBitField(P.KickMembers),
  });
  const page = JSON.stringify((await pick(reply, "3")).mock.calls);
  expect(page).toContain("/expulsar");
  expect(page).not.toContain("/banir");
  expect(page).not.toContain("/historico");
});

it.each([true, false])(
  "abre Moderação diretamente e respeita as permissões (%s)",
  async (allowed) => {
    const { run, dispatch, log } = fixture();
    const id = "111111111111111111";
    const cache = new Collection([
      [id, { name: "ban", type: ApplicationCommandType.ChatInput, id }],
    ]);
    const { reply, text } = await run("help", {
      client: { application: { commands: { cache } } },
      memberPermissions: new PermissionsBitField(allowed ? P.Administrator : 0n),
    });
    expect(text).toContain("Moderação");
    expect(log).toHaveBeenCalledWith("help.visibility", {
      moderation: allowed ? 15 : 0,
      owner: false,
    });
    const shortcut = click(control(reply, "jump"));
    await dispatch(shortcut.input);
    const result = JSON.stringify(shortcut.update.mock.calls);
    expect(result).toContain("Página 4 de 4");
    expect(result).not.toContain(":jump");
    if (allowed) {
      expect(result).toContain("</ban:" + id + ">");
      expect(result).toContain("/historico");
    } else {
      expect(result).toContain("permissões de moderação");
      expect(result).not.toContain("</ban:");
      expect(result).not.toContain("/historico");
    }
  },
);
