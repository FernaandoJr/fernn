import { EventEmitter } from "node:events";
import {
  AuditLogEvent,
  ChannelType,
  Collection,
  ComponentType as C,
  Events,
  InteractionType,
  Locale,
  PermissionFlagsBits as P,
  PermissionsBitField,
  type Client,
} from "discord.js";
import { afterEach, expect, it, vi } from "vitest";
import { createRegistry } from "../../src/commands/registry.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import {
  type Automation,
  type DepartureReason,
  eventGroups,
} from "../../src/database/automation.ts";
import { automationEvents } from "../../src/discord/automation.ts";
import { eventManager } from "../../src/discord/events.ts";
import { validBanner } from "../../src/discord/greetings.ts";
import { loadPreferences } from "../../src/i18n/index.ts";
import { request, control, click } from "../request.ts";

const guildId = "111111111111111111",
  actorId = "222222222222222222",
  roleId = "333333333333333333",
  channelId = "444444444444444444",
  other = "555555555555555555";
const admin = new PermissionsBitField(P.Administrator);
const none = new PermissionsBitField();
const image = "https://cdn.example.com/hello.png";
const message = {
  channel: channelId,
  text: "Oi {user}, {server} tem {memberCount} membros!",
  image,
};
const logConfig = { channel: channelId, groups: [...eventGroups] };
afterEach(() => loadPreferences({ users: new Map(), guilds: new Map() }));
function fixture(automation: Automation = {}) {
  const read = vi.fn().mockResolvedValue({ automation, revision: 7, logChannelId: null });
  const banner = vi.fn();
  const save = vi.fn().mockResolvedValue(true);
  const setLogChannel = vi.fn().mockResolvedValue(true);
  const services = {
    automation: { read, save, banner },
    moderation: {
      setLogChannel,
      logChannel: vi.fn(),
      history: vi.fn(),
      begin: vi.fn(),
      finish: vi.fn(),
      locked: vi.fn(),
    },
  };
  const log = vi.fn();
  const { registered, routes } = createRegistry(log, new Map(), services);
  const dispatch = dispatcher(log, registered, routes);
  const everyone = { id: guildId };
  const role = { id: roleId, name: "Jogos", editable: true, managed: false, permissions: none };
  const second = { ...role, id: other, name: "Notícias" };
  const channel = {
    id: channelId,
    type: ChannelType.GuildText,
    send: vi.fn(),
    permissionsFor: vi.fn((target: unknown) => (target === everyone ? none : admin)),
    permissionOverwrites: { cache: new Map() },
  };
  const emitter = new EventEmitter();
  const events = eventManager(emitter as Client, log);
  automationEvents(events, services, log);
  const guild = {
    id: guildId,
    ownerId: "owner",
    name: "Fernn",
    client: { user: { id: "bot" } },
    memberCount: 1200,
    roles: {
      everyone,
      cache: new Map([
        [roleId, role],
        [other, second],
      ]),
    },
    members: { me: { permissions: admin }, cache: new Map<string, unknown>() },
    fetchAuditLogs: vi.fn().mockResolvedValue({ entries: new Map() }),
    channels: { cache: new Map([[channelId, channel]]) },
  };
  const roles = {
    cache: new Collection<string, typeof role>(),
    add: vi.fn(),
    remove: vi.fn(),
    highest: { comparePositionTo: vi.fn().mockReturnValue(1) },
  };
  const member = {
    id: actorId,
    displayAvatarURL: () => "https://cdn.discordapp.com/avatars/123/abc.png",
    user: { id: actorId, bot: false },
    guild,
    roles,
    permissions: admin,
    pending: false,
    nickname: null,
  };
  const context = {
    guildId,
    guild,
    member,
    memberPermissions: admin,
    user: member.user,
    channelId,
  };
  async function open(name = "settings") {
    const origin = request({
      ...context,
      commandName: name,
      deferReply: vi.fn(() => {
        Object.assign(origin.input, { deferred: true, ephemeral: true });
      }),
      options: {
        getSubcommandGroup: () => null,
        getSubcommand: () => null,
        getChannel: () => null,
        getBoolean: () => null,
      },
    });
    origin.editReply.mockResolvedValue({ id: "m" });
    await dispatch(origin.input);
    return origin.editReply;
  }
  async function act(
    previous: ReturnType<typeof request>["reply"],
    key: string,
    values: string[] = [],
    extra: Record<string, unknown> = {},
  ) {
    const componentType =
      key === "nav-channel"
        ? C.ChannelSelect
        : key === "nav-roles"
          ? C.RoleSelect
          : values.length
            ? C.StringSelect
            : C.Button;
    const action = click(control(previous, key), { ...context, componentType, values, ...extra });
    await dispatch(action.input);
    const text = JSON.stringify([
      action.update.mock.calls,
      action.reply.mock.calls,
      action.editReply.mock.calls,
    ]);
    return { ...action, text };
  }
  async function section(name: string) {
    return (await act(await open(), "nav-page", [name])).update;
  }
  return {
    section,
    open,
    act,
    read,
    save,
    banner,
    setLogChannel,
    role,
    roles,
    channel,
    guild,
    member,
    emitter,
    log,
  };
}

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
const upload = {
  name: "minha imagem.png",
  contentType: "image/png",
  size: png.length,
  url: "https://cdn.discordapp.com/ephemeral-attachments/123/456/banner.png?ex=123",
};
const stored = { ...message, image: "attachment://banner.png" };
function submitted(text: string, files: (typeof upload)[] = []) {
  return {
    type: InteractionType.ModalSubmit,
    isFromMessage: () => true,
    fields: {
      getTextInputValue: () => text,
      getUploadedFiles: () => new Collection(files.map((file, i) => [String(i), file])),
    },
  };
}
afterEach(() => vi.unstubAllGlobals());

it.each(["welcome", "farewell"])(
  "recebe anexo em %s, exibe a prévia e só grava ao confirmar",
  async (key) => {
    const fetch = vi.fn().mockResolvedValue(new Response(png));
    vi.stubGlobal("fetch", fetch);
    const { section, act, save, channel } = fixture({ bots: [roleId] });
    const edit = await act(await section(key), "edit");
    const modal = JSON.stringify(edit.showModal.mock.calls);
    expect(modal).toContain('"type":19');
    expect(modal).toContain('"required":false');
    expect(modal).toContain('"max_values":1');
    expect(modal).not.toContain("URL");
    const submit = (text: string, files: (typeof upload)[]) =>
      act(edit.showModal, "submit", [], submitted(text, files));
    expect((await submit("{bad}", [])).text).toContain("variáveis");
    expect((await submit("oi", [upload, upload])).reply).toHaveBeenCalledOnce();
    expect((await submit("oi", [{ ...upload, contentType: "application/pdf" }])).text).toContain(
      "5 MB",
    );
    const preview = await submit(message.text, [upload]);
    expect(preview.text).toContain("Oi <@" + actorId + ">, Fernn tem 1,200 membros!");
    expect(preview.text).toContain(upload.url);
    const choice = await act(preview.update, "nav-channel", [channelId]);
    const again = await act(choice.update, "edit");
    const textOnly = await act(again.showModal, "submit", [], submitted(message.text));
    expect(textOnly.text).toContain(upload.url);
    expect(save).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    const result = await act(textOnly.update, "confirm");
    expect(result.text).toContain("salvas");
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      upload.url,
      expect.objectContaining({ redirect: "error" }),
    );
    expect(save).toHaveBeenCalledExactlyOnceWith(
      guildId,
      7,
      { bots: [roleId], [key]: stored },
      { kind: key, bytes: png },
    );
    expect(channel.send).not.toHaveBeenCalled();
  },
);
it.each([
  {
    kind: "welcome",
    event: Events.GuildMemberAdd,
    lng: Locale.EnglishUS,
    text: "Welcome to {server}, {user}! We now have {memberCount} members.",
    intro: "Hey, <@" + actorId + ">!",
    line: "Make yourself at home.",
    total: "1,200 members",
  },
  {
    kind: "welcome",
    event: Events.GuildMemberAdd,
    lng: Locale.PortugueseBR,
    text: "Boas-vindas a {server}, {user}! Agora somos {memberCount} membros.",
    intro: "Oi, <@" + actorId + ">!",
    line: "A casa é sua.",
    total: "1.200 membros",
  },
  {
    kind: "farewell",
    event: Events.GuildMemberRemove,
    lng: Locale.SpanishES,
    text: "¡Hasta pronto, {user}!\nTe vamos a extrañar.",
    intro: "¡Hasta pronto, <@" + actorId + ">!",
    line: "Te vamos a extrañar.",
    total: "1 miembro",
  },
] as const)(
  "mostra o mesmo perfil na prévia e em $kind ($lng)",
  async ({ kind, event, lng, text, intro, line, total }) => {
    loadPreferences({ users: new Map(), guilds: new Map([[guildId, lng]]) });
    const { member, guild, channel, emitter, open, act, banner, save } = fixture({
      [kind]: { ...stored, text, reasons: ["leave", "kick", "ban"] },
    });
    if (kind === "farewell") guild.memberCount = 1;
    banner.mockResolvedValue(png);
    const preview = await act(await open(), "nav-page", [kind]);
    emitter.emit(event, member);
    await vi.waitFor(() => expect(channel.send).toHaveBeenCalledOnce());
    const expected = {
      type: C.Container,
      components: [
        {
          type: C.Section,
          accessory: { type: C.Thumbnail, media: { url: member.displayAvatarURL() } },
          components: [
            { content: "## " + intro },
            { content: line },
            { content: "-# Fernn · " + total },
          ],
        },
        { type: C.MediaGallery, items: [{ media: { url: "attachment://banner.png" } }] },
      ],
    };
    expect(channel.send.mock.calls[0]?.[0]).toMatchObject({
      components: [expected],
      allowedMentions: { parse: [] },
      files: [{ attachment: png, name: "banner.png" }],
    });
    expect(preview.editReply.mock.calls[0]?.[0]).toMatchObject({
      components: [expected, { type: C.Container }],
    });
    for (const output of [preview.text, JSON.stringify(channel.send.mock.calls)]) {
      expect(output).not.toContain("accent_color");
      expect(output).not.toContain("ℹ");
    }
    expect(save).not.toHaveBeenCalled();
  },
);

it("preserva Markdown personalizado sem repetir a contagem ou o servidor e funciona sem banner", async () => {
  const { member, emitter, channel } = fixture({
    welcome: { ...message, text: "### Alô, {user}!\n{server} · {memberCount}", image: "" },
  });
  emitter.emit(Events.GuildMemberAdd, member);
  await vi.waitFor(() => expect(channel.send).toHaveBeenCalledOnce());
  expect(channel.send.mock.calls[0]?.[0]).toMatchObject({
    components: [
      {
        components: [
          {
            type: C.Section,
            components: [{ content: "### Alô, <@" + actorId + ">!\nFernn · 1,200" }],
          },
        ],
      },
    ],
  });
});

it("mantém um banner antigo sem novo anexo, permite removê-lo e descarta rascunhos ao trocar de seção", async () => {
  const { section, act, save } = fixture({ welcome: message });
  const edit = await act(await section("welcome"), "edit");
  const preview = await act(edit.showModal, "submit", [], submitted("nova"));
  expect(preview.text).toContain(image);
  const cleared = await act(preview.update, "nav-remove");
  expect(cleared.text).not.toContain(image);
  const home = await act(cleared.update, "nav-page", ["home"]);
  const back = await act(home.update, "nav-page", ["welcome"]);
  expect(back.text).toContain(image);
  expect(save).not.toHaveBeenCalled();
});
it("recupera o anexo salvo ao reabrir o painel e apaga ao confirmar a remoção", async () => {
  const { open, act, save, banner } = fixture({ welcome: stored });
  banner.mockResolvedValue(png);
  const view = await act(await open(), "nav-page", ["welcome"]);
  expect(banner).toHaveBeenCalledWith(guildId, "welcome", 7);
  expect(view.editReply).toHaveBeenCalledWith(
    expect.objectContaining({ files: [{ attachment: png, name: "banner.png" }] }),
  );
  const remove = await act(view.editReply, "nav-remove");
  expect(remove.update).toHaveBeenCalledWith(expect.objectContaining({ attachments: [] }));
  await act(remove.update, "confirm");
  expect(save).toHaveBeenCalledWith(guildId, 7, { welcome: { ...message, image: "" } });
});
it("recusa uma prévia se a versão do arquivo mudou", async () => {
  const { open, act, save } = fixture({ welcome: stored });
  const result = await act(await open(), "nav-page", ["welcome"]);
  expect(result.followUp).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
});
it.each(["permission", "network", "signature"])(
  "não sobrescreve a imagem se o envio falhar (%s)",
  async (mode) => {
    const fetch = vi.fn().mockResolvedValue(new Response(Buffer.alloc(png.length)));
    if (mode === "network") fetch.mockRejectedValue(Error());
    vi.stubGlobal("fetch", fetch);
    const { section, act, save, channel } = fixture({ welcome: message });
    if (mode === "permission")
      channel.permissionsFor.mockReturnValue(
        new PermissionsBitField(P.ViewChannel | P.SendMessages),
      );
    const edit = await act(await section("welcome"), "edit");
    const preview = await act(edit.showModal, "submit", [], submitted("hello", [upload]));
    const result = await act(preview.update, "confirm");
    expect(result.text).toContain(mode === "permission" ? "Anexar arquivos" : "Nada foi salvo");
    expect(save).not.toHaveBeenCalled();
  },
);
it.each([true, false])(
  "envia o banner como arquivo quando há permissão de anexar (%s)",
  async (allowed) => {
    const { banner, member, channel, emitter } = fixture({ welcome: stored });
    banner.mockResolvedValue(png);
    if (!allowed)
      channel.permissionsFor.mockReturnValue(
        new PermissionsBitField(P.ViewChannel | P.SendMessages),
      );
    emitter.emit(Events.GuildMemberAdd, member);
    await vi.waitFor(() => expect(channel.send).toHaveBeenCalledOnce());
    if (allowed) {
      expect(channel.send).toHaveBeenCalledWith(
        expect.objectContaining({ files: [{ name: "banner.png", attachment: png }] }),
      );
      expect(JSON.stringify(channel.send.mock.calls)).toContain("attachment://banner.png");
    } else {
      expect(banner).not.toHaveBeenCalled();
      expect(JSON.stringify(channel.send.mock.calls)).not.toContain("attachment://");
    }
  },
);
it.each([
  "ftp://a.com/a.png",
  "javascript:alert(1)",
  "https://localhost/a.png",
  "https://127.0.0.1/a.jpg",
  "https://a:b@abc.com/1.gif",
  "https://cdn.example.org/no.html",
  "not-a-url",
])("recusa banner inválido %s", (url) => expect(validBanner(url)).toBe(false));

it.each(["humans", "bots", "selectable"])(
  "configura %s e desativa apenas a seção escolhida",
  async (key) => {
    const first = fixture({ welcome: message });
    const pick = await first.act(await first.section(key), "nav-roles", [roleId, other]);
    await first.act(pick.update, "confirm");
    expect(first.save).toHaveBeenCalledWith(guildId, 7, {
      welcome: message,
      [key]: [roleId, other],
    });
    const second = fixture({ welcome: message, [key]: [roleId] });
    const disable = await second.act(await second.section(key), "nav-disable");
    expect(disable.text).toContain("desativar");
    await second.act(disable.update, "confirm");
    expect(second.save).toHaveBeenCalledWith(guildId, 7, { welcome: message });
  },
);

it.each(["lost", "admin", "managed", "hierarchy", "overwrite", "bot", "invalid"])(
  "não delega cargo inseguro (%s)",
  async (mode) => {
    const { act, section, role, roles, channel, save } = fixture();
    const selected = await act(await section("selectable"), "nav-roles", [roleId]);
    if (mode === "admin") role.permissions = admin;
    if (mode === "managed") role.managed = true;
    if (mode === "hierarchy") roles.highest.comparePositionTo.mockReturnValue(0);
    if (mode === "overwrite")
      channel.permissionOverwrites.cache.set(roleId, {
        allow: new PermissionsBitField(P.ManageMessages),
      });
    if (mode === "bot") role.editable = false;
    if (mode === "invalid") role.permissions = new PermissionsBitField(P.BanMembers);
    const result = await act(
      selected.update,
      "confirm",
      [],
      mode === "lost" ? { memberPermissions: new PermissionsBitField(P.ManageGuild) } : {},
    );
    expect(result.text).toContain("permiss");
    expect(save).not.toHaveBeenCalled();
  },
);

it("revalida permissão, destino e concorrência ao salvar", async () => {
  const { section, act, save, channel } = fixture({ welcome: message });
  const view = await section("welcome");
  expect((await act(view, "confirm", [], { memberPermissions: none })).text).toContain("permiss");
  channel.permissionsFor.mockReturnValue(none);
  expect((await act(view, "confirm")).text).toContain("canal de texto");
  expect(save).not.toHaveBeenCalled();
  const fresh = fixture({ farewell: message });
  fresh.save.mockResolvedValue(false);
  expect((await fresh.act(await fresh.section("farewell"), "confirm")).text).toContain(
    "Alguém alterou",
  );
});
it("encaminha o canal de moderação para a configuração existente", async () => {
  const { section, act, setLogChannel } = fixture();
  const picked = await act(await section("moderation"), "nav-channel", [channelId]);
  await act(picked.update, "confirm");
  expect(setLogChannel).toHaveBeenCalledWith(guildId, channelId);
});
it.each([true, false])("exige canal privado para os eventos (%s)", async (visible) => {
  const { section, act, channel, save } = fixture();
  if (visible) channel.permissionsFor.mockReturnValue(admin);
  const selected = await act(await section("events"), "nav-types", ["identity", "messages"]);
  const view = await act(selected.update, "nav-channel", [channelId]);
  const result = await act(view.update, "confirm");
  if (visible) {
    expect(result.text).toContain("oculto");
    expect(save).not.toHaveBeenCalled();
  } else
    expect(save).toHaveBeenCalledWith(guildId, 7, {
      events: { channel: channelId, groups: ["identity", "messages"] },
    });
});
it("recusa valores de navegação desconhecidos", async () => {
  const { open, act, save } = fixture();
  const first = await open();
  expect((await act(first, "nav-page", ["constructor"])).reply).toHaveBeenCalledOnce();
  const event = await act(first, "nav-page", ["events"]);
  expect((await act(event.update, "nav-types", ["x"])).reply).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
});
it.each([true, false])("adiciona ou retira apenas o cargo escolhido (%s)", async (held) => {
  const { roles, role, open, act } = fixture({ selectable: [roleId, other] });
  if (held) roles.cache.set(roleId, role);
  const first = await open("roles");
  const pick = await act(first, "pick", ["1"]);
  const back = await act(pick.update, "prev");
  expect(back.text).toContain(held ? "Remover cargo" : "Adicionar cargo");
  await act(back.update, "confirm");
  expect(held ? roles.remove : roles.add).toHaveBeenCalledExactlyOnceWith(roleId);
  expect(held ? roles.add : roles.remove).not.toHaveBeenCalled();
});
it.each(["removed", "changed", "pending"])(
  "revalida a escolha após mudar o cargo (%s)",
  async (mode) => {
    const { open, read, role, act, member, roles } = fixture({ selectable: [roleId] });
    const first = await open("roles");
    if (mode === "removed") read.mockResolvedValue({ automation: {} });
    if (mode === "changed") role.permissions = admin;
    if (mode === "pending") member.pending = true;
    expect((await act(first, "confirm")).text).toContain("mudou");
    expect(roles.add).not.toHaveBeenCalled();
  },
);
it("lida com servidor sem configuração ou sem cargos", async () => {
  const { open, read } = fixture();
  expect(JSON.stringify((await open("roles")).mock.calls)).toContain("Não há cargos");
  read.mockResolvedValue(undefined);
  expect(JSON.stringify((await open()).mock.calls)).toContain("Não consegui carregar");
  const absent = fixture();
  absent.read.mockResolvedValue(undefined);
  expect(JSON.stringify((await absent.open("roles")).mock.calls)).toContain(
    "Não consegui carregar",
  );
});

it.each([true, false])("recebe membros e separa cargos de bots e pessoas (%s)", async (bot) => {
  loadPreferences({ users: new Map(), guilds: new Map([[guildId, Locale.PortugueseBR]]) });
  const { emitter, member, roles, channel } = fixture({
    humans: [roleId],
    bots: [other],
    welcome: message,
    farewell: { ...message, reasons: ["leave", "kick", "ban"] },
    events: logConfig,
  });
  member.user.bot = bot;
  emitter.emit(Events.GuildMemberAdd, member);
  await vi.waitFor(() => expect(channel.send).toHaveBeenCalledTimes(2));
  expect(roles.add).toHaveBeenCalledExactlyOnceWith(bot ? other : roleId);
  expect(JSON.stringify(channel.send.mock.calls)).toContain("1.200 membros");
  expect(JSON.stringify(channel.send.mock.calls)).toContain("Entrada de membro");
  emitter.emit(Events.GuildMemberRemove, member);
  await vi.waitFor(() => expect(channel.send).toHaveBeenCalledTimes(4));
  expect(JSON.stringify(channel.send.mock.calls)).toContain("Despedida");
  expect(JSON.stringify(channel.send.mock.calls)).toContain("Saída de membro");
  for (const [payload] of channel.send.mock.calls)
    expect(payload).toMatchObject({ allowedMentions: { parse: [] } });
});
it("aguarda a triagem, ignora cargos perigosos e não interrompe outros envios após falha", async () => {
  const { emitter, member, role, roles, log } = fixture({ humans: [roleId, other] });
  role.permissions = admin;
  roles.add.mockRejectedValue(Error("forbidden"));
  const pending = { ...member, pending: true };
  emitter.emit(Events.GuildMemberAdd, pending);
  await new Promise((resolve) => setImmediate(resolve));
  expect(roles.add).not.toHaveBeenCalled();
  emitter.emit(Events.GuildMemberUpdate, pending, member);
  await vi.waitFor(() =>
    expect(log).toHaveBeenCalledWith("automation.role_failed", expect.anything()),
  );
  expect(roles.add).toHaveBeenCalledExactlyOnceWith(other);
});
it("registra mudanças de apelido, cargos e voz sem confundir mute com troca de canal", async () => {
  const { emitter, member, role, roles, channel, guild } = fixture({ events: logConfig });
  roles.cache.set(roleId, role);
  const previous = {
    ...member,
    nickname: "Primeiro",
    roles: { cache: new Collection([[other, { id: other, name: "Antigo" }]]) },
  };
  emitter.emit(Events.GuildMemberUpdate, previous, member);
  emitter.emit(Events.GuildMemberUpdate, { ...previous, partial: true }, member);
  emitter.emit(Events.GuildMemberUpdate, member, member);
  const state = { id: actorId, guild, channelId: other };
  const left = { ...state, channelId: null };
  emitter.emit(Events.VoiceStateUpdate, state, state);
  emitter.emit(Events.VoiceStateUpdate, left, state);
  emitter.emit(Events.VoiceStateUpdate, state, left);
  emitter.emit(Events.VoiceStateUpdate, state, { ...state, channelId });
  await vi.waitFor(() => expect(channel.send).toHaveBeenCalledTimes(5));
  const text = JSON.stringify(channel.send.mock.calls);
  for (const fragment of [
    "Primeiro",
    "Antigo",
    "Jogos",
    "Disconnected",
    "Member profile updated",
    other,
    channelId,
  ])
    expect(text).toContain(fragment);
});
it("registra criação, edição e exclusão de canais e cargos", async () => {
  const { emitter, role, guild, channel } = fixture({ events: logConfig });
  const old = { ...role, guild, isDMBased: () => false };
  const changed = { ...old, name: "Canal novo" };
  for (const event of [
    Events.ChannelCreate,
    Events.ChannelDelete,
    Events.GuildRoleCreate,
    Events.GuildRoleDelete,
  ])
    emitter.emit(event, old);
  for (const event of [Events.ChannelUpdate, Events.GuildRoleUpdate])
    emitter.emit(event, old, changed);
  await vi.waitFor(() => expect(channel.send).toHaveBeenCalledTimes(6));
  const text = JSON.stringify(channel.send.mock.calls);
  expect(text).toContain("Jogos → Canal novo");
  expect(text).toContain("Channel deleted");
  expect(text).toContain("Role created");
});
it("registra somente metadados, inclusive exclusões em lote e mensagens parciais", async () => {
  const { emitter, channel, guild } = fixture({ events: logConfig });
  const raw = {
    guild,
    channelId: other,
    client: guild.client,
    id: "id-mensagem",
    content: "texto privado",
    author: { id: actorId },
  };
  emitter.emit(Events.MessageDelete, { ...raw, author: null });
  emitter.emit(Events.MessageUpdate, raw, { ...raw, editedTimestamp: 1 });
  emitter.emit(Events.MessageUpdate, raw, raw);
  emitter.emit(Events.MessageDelete, { ...raw, channelId });
  emitter.emit(Events.MessageDelete, { ...raw, author: guild.client.user });
  emitter.emit(Events.MessageBulkDelete, { size: 5 }, { id: other, guild });
  await vi.waitFor(() => expect(channel.send).toHaveBeenCalledTimes(3));
  const text = JSON.stringify(channel.send.mock.calls);
  expect(text).toContain("id-mensagem");
  expect(text).toContain("Message edited");
  expect(text).toContain("Messages deleted · 5");
  expect(text).toContain(actorId);
  expect(text).not.toContain("texto privado");
});
it("não envia eventos inativos, de outro grupo ou em destino que ficou público", async () => {
  for (const config of [
    {},
    { events: { channel: channelId, groups: ["messages" as const] } },
    { events: logConfig },
  ]) {
    const { emitter, channel, member } = fixture(config);
    if (config.events === logConfig) channel.permissionsFor.mockReturnValue(admin);
    emitter.emit(Events.GuildMemberAdd, member);
    await new Promise((resolve) => setImmediate(resolve));
    expect(channel.send).not.toHaveBeenCalled();
  }
});

it("não salva se o membro da interação ficar indisponível", async () => {
  const { section, act, save } = fixture({ humans: [roleId] });
  const result = await act(await section("humans"), "confirm", [], { member: null });
  expect(result.text).toContain("ação");
  expect(save).not.toHaveBeenCalled();
});
it("não envia boas-vindas se o destino ficar indisponível", async () => {
  const { channel, member, emitter, guild } = fixture({ welcome: message });
  guild.channels.cache.clear();
  emitter.emit(Events.GuildMemberAdd, member);
  await new Promise((resolve) => setImmediate(resolve));
  expect(channel.send).not.toHaveBeenCalled();
});

afterEach(() => {
  vi.useRealTimers();
});

it("filtra as despedidas por saída voluntária por padrão e grava múltiplas opções só ao confirmar", async () => {
  const { act, section, save } = fixture({ farewell: message });
  const view = await section("farewell");
  const text = JSON.stringify(view.mock.calls);
  expect(text).toContain("Saída voluntária");
  expect(text).toContain("Expulsão");
  expect(view.mock.calls[0]?.[0]).toMatchObject({
    components: [
      {},
      {
        components: [
          {},
          {},
          {},
          {},
          {
            components: [
              {
                options: [
                  { value: "leave", default: true },
                  { value: "kick", default: false },
                  { value: "ban", default: false },
                ],
              },
            ],
          },
          {},
          {},
        ],
      },
    ],
  });
  for (const values of [["other"], ["leave", "leave"], []]) {
    expect((await act(view, "nav-departures", values)).reply).toHaveBeenCalledOnce();
  }
  const selected = await act(view, "nav-departures", ["kick", "ban"]);
  const edited = await act(selected.update, "edit");
  const preview = await act(edited.showModal, "submit", [], submitted("Tchau!"));
  expect(save).not.toHaveBeenCalled();
  await act(preview.update, "confirm");
  expect(save).toHaveBeenCalledWith(guildId, 7, {
    farewell: { ...message, text: "Tchau!", reasons: ["kick", "ban"] },
  });
});

it.each([true, false])("requer auditoria só para filtrar (%s)", async (filtered) => {
  const { act, section, save, guild } = fixture({ farewell: message });
  guild.members.me.permissions = none;
  const view = await section("farewell");
  expect(JSON.stringify(view.mock.calls)).toContain("registro de auditoria");
  const current = filtered
    ? view
    : (await act(view, "nav-departures", ["leave", "kick", "ban"])).update;
  await act(current, "confirm");
  expect(save).toHaveBeenCalledTimes(filtered ? 0 : 1);
});

function auditEntry(action: AuditLogEvent, targetId = actorId, delta = 0) {
  return { action, targetId, createdTimestamp: Date.now() + delta };
}
it.each([
  [undefined, undefined, true],
  [undefined, AuditLogEvent.MemberKick, false],
  [undefined, AuditLogEvent.MemberBanAdd, false],
  [["kick"], AuditLogEvent.MemberKick, true],
  [["ban"], AuditLogEvent.MemberKick, false],
  [["kick", "ban"], AuditLogEvent.MemberBanAdd, true],
  [["kick", "ban"], undefined, false],
  [undefined, AuditLogEvent.MemberPrune, false],
  [undefined, AuditLogEvent.MemberRoleUpdate, true],
] as const)("filtra despedidas %j com evento %s", async (reasons, action, expected) => {
  vi.useFakeTimers();
  const settings: DepartureReason[] = [...(reasons ?? [])];
  const { guild, member, channel, emitter } = fixture({
    farewell: reasons ? { ...message, reasons: settings } : message,
  });
  guild.fetchAuditLogs.mockResolvedValue({
    entries: [
      auditEntry(AuditLogEvent.MemberKick, other),
      auditEntry(AuditLogEvent.MemberBanAdd, actorId, -60000),
      ...(action ? [auditEntry(action)] : []),
    ],
  });
  emitter.emit(Events.GuildMemberRemove, member);
  await vi.advanceTimersByTimeAsync(3900);
  expect(channel.send).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(150);
  expect(guild.fetchAuditLogs).toHaveBeenCalledOnce();
  expect(channel.send).toHaveBeenCalledTimes(expected ? 1 : 0);
});

it.each(["denied", "failed", "ambiguous", "truncated", "rejoined", "changed"])(
  "omite despedida em caso de dúvida (%s)",
  async (mode) => {
    vi.useFakeTimers();
    const { guild, member, channel, emitter, read } = fixture({ farewell: message });
    if (mode === "denied") guild.members.me.permissions = none;
    if (mode === "failed") guild.fetchAuditLogs.mockRejectedValue(Error());
    if (mode === "ambiguous")
      guild.fetchAuditLogs.mockResolvedValue({
        entries: [auditEntry(AuditLogEvent.MemberKick), auditEntry(AuditLogEvent.MemberBanAdd)],
      });
    if (mode === "truncated") guild.fetchAuditLogs.mockResolvedValue({ entries: { size: 100 } });
    emitter.emit(Events.GuildMemberRemove, member);
    await vi.advanceTimersByTimeAsync(1500);
    if (mode === "rejoined") guild.members.cache.set(actorId, member);
    if (mode === "changed") read.mockResolvedValue({ revision: 8, automation: {} });
    await vi.advanceTimersByTimeAsync(3000);
    expect(channel.send).not.toHaveBeenCalled();
  },
);

it("agrupa consultas de auditoria e separa os membros de cada saída", async () => {
  vi.useFakeTimers();
  const { guild, member, channel, emitter } = fixture({ farewell: message });
  guild.fetchAuditLogs.mockResolvedValue({ entries: [auditEntry(AuditLogEvent.MemberKick)] });
  emitter.emit(Events.GuildMemberRemove, member);
  emitter.emit(Events.GuildMemberRemove, { ...member, id: other });
  await vi.advanceTimersByTimeAsync(4500);
  expect(guild.fetchAuditLogs).toHaveBeenCalledOnce();
  expect(channel.send).toHaveBeenCalledOnce();
  expect(JSON.stringify(channel.send.mock.calls)).toContain(other);
});
