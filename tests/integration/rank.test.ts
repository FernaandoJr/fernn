import sharp from "sharp";
import {
  ComponentType,
  Locale,
  InteractionType,
  MessageFlags,
  type AttachmentBuilder,
} from "discord.js";
import { it, expect, vi, afterEach } from "vitest";
import { rankAvatar, rankBackground } from "../../src/discord/rank-assets.ts";
import { threshold, levelDefaults } from "../../src/discord/levels.ts";
import { defaultStyle, colors, themes, progress, type Rank } from "../../src/ui/rank-art.ts";
import { renderRank } from "../../src/ui/rank-image.ts";
import type { rankStore } from "../../src/database/rank.ts";
import { request } from "../request.ts";
import { fixture, actorId, other, guildId, channelId, admin, none } from "./automation-fixture.ts";

const sample: Rank = {
  name: "Fernando",
  total: threshold(27) + 980,
  rank: 3,
  lng: Locale.PortugueseBR,
};
const avatar = "https://cdn.discordapp.com/avatars/123/a_aaa111.png?size=256";
const red = await sharp({ create: { width: 48, height: 36, channels: 3, background: "#ff0000" } })
  .png()
  .toBuffer();
const uploaded = {
  url: "https://cdn.discordapp.com/attachments/123/456/aaa.png",
  size: red.length,
  name: "aaa.png",
  contentType: "image/png",
};
const response = () => new Response(new Uint8Array(red));
afterEach(() => vi.unstubAllGlobals());

it("calcula o progresso dentro do nível sem arredondar para o próximo", () => {
  expect(progress(sample)).toMatchObject({
    level: 27,
    fraction: "980 / 1.450 XP",
    percent: "67%",
    xp: "21.230 XP",
    place: "#3",
  });
  expect(progress({ ...sample, rank: null, total: 0 })).toMatchObject({
    percent: "0%",
    place: "—",
  });
  expect(progress({ ...sample, total: 29 }).percent).toBe("29%");
  expect(progress({ ...sample, total: threshold(10) - 1 }).percent).toBe("99%");
  expect(progress({ ...sample, total: threshold(10) }).percent).toBe("0%");
});
it("troca de paleta nos marcos e mantém uma cor personalizada", () => {
  expect([0, 10, 25, 50, 75, 100].map((i) => colors(defaultStyle, i).theme)).toEqual([
    "moon",
    "lagoon",
    "azure",
    "sakura",
    "ember",
    "gold",
  ]);
  expect(colors({ ...defaultStyle, accent: "#123ABC" }, 42).start).toBe("#123ABC");
  expect(colors({ ...defaultStyle, accent: "'bad value'" }, 42)).toEqual(colors(defaultStyle, 42));
});
it.each(themes)(
  "renderiza o tema %s com PNG transparente nos cantos e avatar circular",
  async (theme) => {
    const bytes = await renderRank(sample, { ...defaultStyle, theme }, red);
    expect(await sharp(bytes).metadata()).toMatchObject({
      width: 1200,
      height: 480,
      format: "png",
      hasAlpha: true,
    });
    const { data, info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) =>
      data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4);
    expect(pixel(0, 0)[3]).toBe(0);
    expect([...pixel(151, 145)]).toEqual([255, 0, 0, 255]);
    expect(pixel(74, 69)[1]).toBeGreaterThan(0);
    expect(pixel(210, 360)).not.toEqual(pixel(1100, 360));
  },
);
it.each([Locale.PortugueseBR, Locale.EnglishUS, Locale.SpanishES] as const)(
  "suporta nomes extensos, marcação e pontuação elevada em %s",
  async (lng) => {
    const card = await renderRank(
      {
        ...sample,
        lng,
        name: '<b> 🌸 你好 & " Fernn muito longo 👩‍💻 </b>',
        total: 99999999,
        rank: 9999999,
      },
      defaultStyle,
      Buffer.from("bad"),
    );
    expect(card.length).toBeGreaterThan(20000);
  },
);
it("normaliza o anexo em WebP e descarta origens e formatos inválidos", async () => {
  const fetcher = vi.fn(response);
  vi.stubGlobal("fetch", fetcher);
  expect(await rankBackground({ ...uploaded, url: "https://example.com/a.png" })).toBeUndefined();
  expect(fetcher).not.toHaveBeenCalled();
  const background = await rankBackground(uploaded);
  expect(await sharp(background!).metadata()).toMatchObject({
    width: 1200,
    height: 480,
    format: "webp",
  });
  expect(
    (await renderRank(sample, { ...defaultStyle, background: background! }, null)).length,
  ).toBeGreaterThan(10000);
});
it("restringe o avatar ao CDN, tipo e tamanho esperados", async () => {
  const fetcher = vi.fn(response);
  vi.stubGlobal("fetch", fetcher);
  expect(await rankAvatar("https://elsewhere.invalid/avatars/123/a_aaa111.png")).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
  expect(await rankAvatar(avatar)).toEqual(red);
  fetcher.mockImplementationOnce(() => new Response("bad"));
  expect(await rankAvatar(avatar)).toBeNull();
  fetcher.mockImplementationOnce(() => new Response(new Uint8Array(1024 * 1024 + 1)));
  expect(await rankAvatar(avatar)).toBeNull();
  fetcher.mockImplementationOnce(() => new Response(null, { status: 404 }));
  expect(await rankAvatar(avatar)).toBeNull();
});
function setup(enabled = true) {
  const f = fixture({ levels: { ...levelDefaults(), enabled } });
  const cards = {
    metadata: vi.fn<ReturnType<typeof rankStore>["metadata"]>(),
    read: vi.fn<ReturnType<typeof rankStore>["read"]>(),
    save: vi.fn<ReturnType<typeof rankStore>["save"]>().mockResolvedValue(true),
  };
  const xp = {
    get: vi.fn().mockResolvedValue({ total: sample.total }),
    rank: vi.fn().mockResolvedValue(3),
  };
  Object.assign(f.services, { cards, xp });
  const fetcher = vi.fn(response);
  vi.stubGlobal("fetch", fetcher);
  const user = { id: actorId, displayName: "Fernando", displayAvatarURL: () => avatar };
  const open = async (name = "customize", permissions = admin, fail = false) => {
    const req = request({
      commandName: name,
      guildId,
      channelId,
      guild: f.guild,
      appPermissions: permissions,
      user,
      options: {
        getUser: () => ({ ...user, id: other }),
        getSubcommandGroup: () => null,
        getSubcommand: () => null,
      },
      deferReply: vi.fn((options?: { flags?: number }) => {
        Object.assign(req.input, {
          deferred: true,
          ephemeral: options?.flags === MessageFlags.Ephemeral,
        });
      }),
    });
    if (fail) req.editReply.mockRejectedValueOnce(Error("hidden"));
    req.editReply.mockResolvedValue({ id: "m" });
    await f.dispatch(req.input);
    expect(req.input).toMatchObject({ deferred: true, ephemeral: name !== "rank" });
    return req.editReply;
  };
  return { ...f, open, cards, xp, fetcher };
}
it("entrega no canal uma única imagem com descrição acessível para o perfil escolhido", async () => {
  const f = setup();
  const reply = await f.open("rank");
  expect(f.cards.read).toHaveBeenCalledWith(guildId, other);
  const sent = reply.mock.calls[0]![0] as { files: AttachmentBuilder[] };
  expect(sent.files).toHaveLength(1);
  expect(sent.files[0]!.description).toContain("470 XP");
  expect(sent.files[0]!.name).toBe("fernn-rank.png");
  expect(Buffer.isBuffer(sent.files[0]!.attachment)).toBe(true);
});
it("preserva o rank público e bloqueia a edição quando o fundo fica indisponível", async () => {
  const f = setup();
  f.cards.read.mockRejectedValue(Error("offline"));
  f.cards.metadata.mockResolvedValue({
    guildId,
    userId: other,
    revision: 3,
    theme: "gold",
    accent: null,
    backgroundAssetId: "asset",
  });
  const reply = await f.open("rank");
  expect(f.cards.metadata).toHaveBeenCalledWith(guildId, other);
  expect(reply.mock.calls[0]![0]).toMatchObject({ files: [{ name: "fernn-rank.png" }] });
  const editor = await f.open();
  expect(editor.mock.calls[0]![0]).toEqual(expect.any(String));
  expect(f.cards.save).not.toHaveBeenCalled();
});
it("usa a resposta nativa quando o envio do PNG falha", async () => {
  const f = setup();
  const reply = await f.open("rank", admin, true);
  expect(reply).toHaveBeenCalledTimes(2);
  expect(reply.mock.calls[1]![0]).toMatchObject({ flags: MessageFlags.IsComponentsV2 });
  expect(JSON.stringify(reply.mock.calls[1])).toContain("Nível 27");
});
it("mantém as simulações privadas quando o XP estiver desligado", async () => {
  const f = setup(false);
  const reply = await f.open();
  const change = await f.act(reply, "nav-theme", ["sakura"]);
  expect(change.text).toContain("sem salvar");
  expect(change.text).not.toContain(":confirm");
  expect(f.cards.save).not.toHaveBeenCalled();
});
it("bloqueia o editor sem a permissão de anexar arquivos", async () => {
  const f = setup();
  expect(JSON.stringify((await f.open("customize", none)).mock.calls)).toContain("Anexar arquivos");
  expect(f.fetcher).not.toHaveBeenCalled();
});
it("altera somente o perfil do autor e separa as prévias do nível verdadeiro", async () => {
  const f = setup();
  const start = await f.open();
  const simulated = await f.act(start, "nav-sample", ["100"]);
  expect(simulated.text).toContain("fictícios");
  expect(simulated.text).not.toContain(":confirm");
  const current = await f.act(simulated.editReply, "nav-sample", ["current"]);
  const theme = await f.act(current.editReply, "nav-theme", ["gold"]);
  expect(f.cards.save).not.toHaveBeenCalled();
  await f.act(theme.editReply, "confirm");
  expect(f.cards.save).toHaveBeenCalledWith(guildId, actorId, 0, {
    ...defaultStyle,
    theme: "gold",
  });
  expect(f.xp.get).toHaveBeenCalledOnce();
});
it("valida cor, envio de imagem e remoção antes de salvar", async () => {
  const f = setup();
  const modal = await f.act(await f.open(), "edit");
  expect(modal.showModal.mock.calls[0]![0]).toMatchObject({
    components: [
      {
        type: ComponentType.Label,
        component: { type: ComponentType.ColorPicker, custom_id: "accent", required: false },
      },
      {
        type: ComponentType.Label,
        component: { type: ComponentType.FileUpload, custom_id: "background" },
      },
    ],
  });
  const submit = (color: number, upload = uploaded) =>
    f.act(modal.showModal, "submit", [], {
      type: InteractionType.ModalSubmit,
      isFromMessage: () => true,
      fields: {
        getPickedColor: () => color,
        getUploadedFiles: () => ({ size: 1, first: () => upload }),
      },
    });
  for (const bad of [-1, 0x1000000, 1.5]) expect((await submit(bad)).reply).toHaveBeenCalledOnce();
  expect((await submit(0, { ...uploaded, size: 12 })).followUp).toHaveBeenCalledOnce();
  const result = await submit(0xfedcba);
  expect(result.text).toContain("substitui a paisagem");
  const removed = await f.act(result.editReply, "nav-remove");
  expect(f.cards.save).not.toHaveBeenCalled();
  await f.act(removed.editReply, "confirm");
  expect(f.cards.save).toHaveBeenCalledWith(guildId, actorId, 0, {
    ...defaultStyle,
    accent: "#FEDCBA",
  });
});
it("confere a revisão ao restaurar o padrão e avisa se houve conflito", async () => {
  const f = setup();
  f.cards.read.mockResolvedValue({
    ...defaultStyle,
    accent: "#CC0011",
    userId: actorId,
    guildId,
    revision: 7,
  });
  f.cards.save.mockResolvedValue(false);
  const reset = await f.act(await f.open(), "nav-reset");
  const result = await f.act(reset.editReply, "confirm");
  expect(f.cards.save).toHaveBeenCalledWith(guildId, actorId, 7, defaultStyle);
  expect(result.text).toContain("Alguém");
});

it("salva o fundo recortado após confirmar a prévia", async () => {
  const f = setup();
  const modal = await f.act(await f.open(), "edit");
  const preview = await f.act(modal.showModal, "submit", [], {
    type: InteractionType.ModalSubmit,
    isFromMessage: () => true,
    fields: {
      getPickedColor: () => null,
      getUploadedFiles: () => ({ size: 1, first: () => uploaded }),
    },
  });
  expect(f.cards.save).not.toHaveBeenCalled();
  await f.act(preview.editReply, "confirm");
  const saved = f.cards.save.mock.calls[0]![3];
  expect(await sharp(saved.background!).metadata()).toMatchObject({
    format: "webp",
    width: 1200,
    height: 480,
  });
  expect(saved.accent).toBeNull();
});
it("mostra o cartão mesmo quando o CDN do avatar está indisponível", async () => {
  const f = setup();
  f.fetcher.mockImplementationOnce(() => {
    throw new Error("offline");
  });
  const reply = await f.open("rank");
  expect(reply.mock.calls[0]![0]).toMatchObject({ files: [{ name: "fernn-rank.png" }] });
});

it.each([
  [0, "#000000"],
  [0x00ab01, "#00AB01"],
  [0xffffff, "#FFFFFF"],
  [null, null],
] as const)("aplica a cor %s ou volta ao tema sem trocar o fundo", async (color, accent) => {
  const f = setup();
  const background = await sharp(red).resize(1200, 480).webp().toBuffer();
  f.cards.read.mockResolvedValue({
    theme: "moon",
    accent: "#012345",
    background,
    userId: actorId,
    guildId,
    revision: 2,
  });
  const modal = await f.act(await f.open(), "edit");
  expect(modal.showModal.mock.calls[0]![0]).toMatchObject({
    components: [{ component: { type: ComponentType.ColorPicker, default: 0x012345 } }, {}],
  });
  const getPickedColor = vi.fn(() => color);
  const preview = await f.act(modal.showModal, "submit", [], {
    type: InteractionType.ModalSubmit,
    isFromMessage: () => true,
    fields: { getPickedColor, getUploadedFiles: () => null },
  });
  expect(getPickedColor).toHaveBeenCalledWith("accent");
  expect(f.cards.save).not.toHaveBeenCalled();
  await f.act(preview.editReply, "confirm");
  expect(f.cards.save).toHaveBeenCalledWith(guildId, actorId, 2, {
    theme: "moon",
    accent,
    background,
  });
});
