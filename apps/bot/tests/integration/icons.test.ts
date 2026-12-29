import { EventEmitter } from "node:events";
import {
  Collection,
  Events,
  GuildFeature,
  InteractionType,
  type Client,
  type Guild,
} from "discord.js";
import sharp from "sharp";
import { afterEach, expect, it, vi } from "vitest";
import { emptyRotation, type IconStore, type IconState } from "../../src/database/icons.ts";
import { advance, rotate, startRotations } from "../../src/discord/icon-rotation.ts";
import { captureIcon, prepareIcon } from "../../src/discord/icon-images.ts";
import { fixture, guildId, actorId, none } from "./automation-fixture.ts";

const png = await sharp({ create: { width: 20, height: 30, channels: 3, background: "navy" } })
  .png()
  .toBuffer();
const file = {
  name: "fern.png",
  size: png.length,
  contentType: "image/png",
  url: "https://cdn.discordapp.com/attachments/1/2/fern.png?ex=abc",
};
const entries = ["Lua", "Sol", "Mar"].map((name, i) => ({
  id: String(i),
  name,
  format: "png" as const,
}));
const cdn = "https://cdn.discordapp.com/icons/" + guildId + "/abc.png?size=1024";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
function setup(count = 2, active = false) {
  const f = fixture();
  const guild = Object.assign(f.guild, {
    available: true,
    features: [] as GuildFeature[],
    icon: null as string | null,
    iconURL: vi.fn(() => cdn),
    setIcon: vi.fn(),
  });
  let row = emptyRotation(guildId);
  row.state.items = structuredClone(entries.slice(0, count));
  if (active) row.dueAt = new Date(1);
  const write = vi.fn<IconStore["write"]>(async (old, state, dueAt, _change, step) => {
    if (old.revision !== row.revision) return;
    row = {
      ...row,
      state,
      dueAt,
      revision: row.revision + 1,
      lockedUntil: step === "claim" ? new Date() : null,
    };
    return row;
  });
  const store = {
    read: vi.fn<IconStore["read"]>(async () => row),
    file: vi.fn<IconStore["file"]>().mockResolvedValue(png),
    write,
    due: vi.fn<IconStore["due"]>(async () => (row.dueAt ? [row] : [])),
  };
  Object.assign(f.services, { icons: store });
  let now = Date.now();
  vi.spyOn(Date, "now").mockImplementation(() => now);
  const panel = async () => {
    now += 2100;
    return f.act(await f.open(), "nav-page", ["icons"]);
  };
  return { ...f, store, guild, current: () => row, live: guild as unknown as Guild, panel };
}
function submit(upload = file) {
  return {
    type: InteractionType.ModalSubmit,
    isFromMessage: () => true,
    fields: {
      getTextInputValue: () => "Floresta",
      getUploadedFiles: () => new Collection([["1", upload]]),
    },
  };
}
it("confirma o recorte antes de salvar e mantém o arquivo separado do ícone do servidor", async () => {
  const f = setup(0);
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Response(new Uint8Array(png))),
  );
  const open = await f.panel();
  const modal = await f.act(open.update, "edit");
  expect(JSON.stringify(modal.showModal.mock.calls)).toContain('"min_values":1');
  const preview = await f.act(modal.showModal, "submit", [], submit());
  expect(preview.text).toContain("Floresta");
  expect(preview.text).toContain("attachment://icon.png");
  expect(f.store.write).not.toHaveBeenCalled();
  const saved = await f.act(preview.editReply, "confirm");
  expect(saved.text).toContain("1 / 12");
  const repeated = await f.act(saved.editReply, "edit");
  expect(repeated.showModal).toHaveBeenCalledOnce();
  const upload = f.store.write.mock.calls[0]?.[3];
  expect(upload?.bytes).toBeInstanceOf(Buffer);
  expect(await sharp(upload!.bytes!).metadata()).toMatchObject({
    width: 1024,
    height: 1024,
    format: "png",
  });
  expect(f.current().state.items[0]?.name).toBe("Floresta");
  expect(f.guild.setIcon).not.toHaveBeenCalled();
});
it("rejeita imagens inválidas e recortes repetidos", async () => {
  const f = setup();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Response(new Uint8Array(png))),
  );
  const prepared = await prepareIcon(file);
  f.current().state.items[0]!.id = prepared!.id;
  const modal = await f.act((await f.panel()).editReply, "edit");
  const bad = await f.act(
    modal.showModal,
    "submit",
    [],
    submit({ ...file, url: "https://example.org/test.png" }),
  );
  expect(bad.text).toContain("5 MB");
  const duplicate = await f.act(modal.showModal, "submit", [], submit());
  expect(JSON.stringify(duplicate.followUp.mock.calls)).toContain("já está");
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Response(Buffer.alloc(png.length))),
  );
  expect(await prepareIcon(file)).toBeUndefined();
  expect(f.store.write).not.toHaveBeenCalled();
});
it("processa GIF animado só para servidores compatíveis", async () => {
  const pixels = Buffer.from([255, 0, 0, 0, 255, 0]);
  const gif = await sharp(pixels, { raw: { width: 1, height: 2, channels: 3, pageHeight: 1 } })
    .gif({ delay: [100, 100] })
    .toBuffer();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Response(new Uint8Array(gif))),
  );
  const attachment = { ...file, name: "fern.gif", size: gif.length, contentType: "image/gif" };
  const prepared = await prepareIcon(attachment);
  expect(prepared?.format).toBe("gif");
  expect((await sharp(prepared!.bytes).metadata()).pages).toBe(2);
  const f = setup(0);
  const modal = await f.act((await f.panel()).update, "edit");
  const denied = await f.act(modal.showModal, "submit", [], submit(attachment));
  expect(JSON.stringify(denied.followUp.mock.calls)).toContain("animados");
  f.guild.features.push(GuildFeature.AnimatedIcon);
  const ok = await f.act(modal.showModal, "submit", [], submit(attachment));
  expect(ok.text).toContain("attachment://icon.gif");
});
it("navega, remove a imagem escolhida e pausa ao sobrar uma", async () => {
  const f = setup(2, true);
  const page = await f.panel();
  const selected = await f.act(page.editReply, "nav-icon", ["1"]);
  expect(selected.text).toContain("2 · Sol");
  const review = await f.act(selected.editReply, "nav-delete");
  await f.act(review.editReply, "confirm");
  expect(f.current().dueAt).toBeNull();
  expect(f.current().state.items).toEqual(entries.slice(0, 1));
  expect(f.store.write.mock.calls[0]?.[3]).toEqual({ id: "1", bytes: null });
  expect(f.guild.setIcon).not.toHaveBeenCalled();
});
it("altera intervalo e ordem, pausa e volta à central sem modificar o ícone", async () => {
  const f = setup(2, true);
  const page = await f.panel();
  expect((await f.act(page.editReply, "nav-time", ["0s"])).reply).toHaveBeenCalledOnce();
  const choice = await f.act(page.editReply, "nav-time", ["6r"]);
  await f.act(choice.update, "confirm");
  expect(f.current().state).toMatchObject({ hours: 6, random: true });
  expect(f.current().dueAt!.getTime()).toBeGreaterThan(Date.now() + 5 * 3600000);
  const pause = await f.act((await f.panel()).editReply, "nav-pause");
  await f.act(pause.update, "confirm");
  expect(f.current().dueAt).toBeNull();
  const back = await f.act((await f.panel()).editReply, "nav-back");
  expect(back.text).toContain("Cargos por reação");
  expect(f.guild.setIcon).not.toHaveBeenCalled();
});
it("inicia, avança e restaura o arquivo original após reinício", async () => {
  const f = setup();
  f.guild.icon = "abc";
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Response(new Uint8Array(png))),
  );
  const start = await f.act((await f.panel()).editReply, "nav-start");
  expect(start.text).toContain("Lua");
  expect(f.guild.setIcon).not.toHaveBeenCalled();
  await f.act(start.editReply, "confirm");
  expect(f.store.write.mock.calls[0]?.[3]).toEqual({ id: "original", bytes: png });
  expect(f.current().state).toMatchObject({ current: "0", original: "png" });
  expect(f.current().dueAt).toBeInstanceOf(Date);
  const next = await f.act((await f.panel()).editReply, "nav-next");
  expect(next.text).toContain("Sol");
  await f.act(next.editReply, "confirm");
  expect(f.current().state.current).toBe("1");
  const restore = await f.act((await f.panel()).editReply, "nav-restore");
  await f.act(restore.editReply, "confirm");
  expect(f.guild.setIcon).toHaveBeenCalledTimes(3);
  expect(f.guild.setIcon).toHaveBeenLastCalledWith(
    "data:image/png;base64," + png.toString("base64"),
    expect.stringContaining(actorId),
  );
  expect(f.current()).toMatchObject({ state: { original: null, current: null }, dueAt: null });
  expect(f.store.write.mock.calls.at(-1)?.[3]).toEqual({ id: "original", bytes: null });
});
it("restaura a ausência de ícone sem ativar trocas automáticas", async () => {
  const f = setup(1);
  const next = await f.act((await f.panel()).editReply, "nav-next");
  await f.act(next.editReply, "confirm");
  expect(f.current().dueAt).toBeNull();
  const restore = await f.act((await f.panel()).editReply, "nav-restore");
  expect(restore.text).toContain("não tinha ícone");
  await f.act(restore.update, "confirm");
  expect(f.guild.setIcon).toHaveBeenLastCalledWith(null, expect.any(String));
});
it("revalida permissões de usuário e bot na confirmação", async () => {
  const f = setup();
  const next = await f.act((await f.panel()).editReply, "nav-next");
  const denied = await f.act(next.editReply, "confirm", [], { memberPermissions: none });
  expect(denied.reply).toHaveBeenCalledOnce();
  f.guild.members.me.permissions = none;
  const attempt = await f.act(next.editReply, "confirm");
  expect(attempt.text).toContain("Gerenciar servidor");
  expect(f.guild.setIcon).not.toHaveBeenCalled();
});
it("preserva o ciclo aleatório entre reinícios e evita repetição entre ciclos", () => {
  let state: IconState = { ...emptyRotation(guildId).state, items: entries, random: true };
  for (let i = 0; i < 30; i++) {
    const ids = new Set<string>();
    for (let j = 0; j < 3; j++) {
      const previous = state.current;
      state = advance(structuredClone(state));
      expect(state.current).not.toBe(previous);
      ids.add(state.current!);
    }
    expect(ids.size).toBe(3);
  }
});
it("aplica somente uma troca em caso de confirmação concorrente", async () => {
  const f = setup();
  const row = f.current();
  const outcomes = await Promise.all([
    rotate(f.store, f.live, row, "next"),
    rotate(f.store, f.live, row, "next"),
  ]);
  expect(outcomes.sort()).toEqual(["conflict", "ok"]);
  expect(f.guild.setIcon).toHaveBeenCalledOnce();
});
it.each(["cdn", "file", "api", "permission"])(
  "pausa em falha (%s) sem avançar o ciclo",
  async (kind) => {
    const f = setup(2, true);
    if (kind === "cdn") {
      f.guild.icon = "abc";
      vi.stubGlobal(
        "fetch",
        vi.fn(() => new Response(null, { status: 404 })),
      );
    }
    if (kind === "file") f.store.file.mockResolvedValue(undefined);
    if (kind === "api") f.guild.setIcon.mockRejectedValue(Error());
    if (kind === "permission") f.guild.members.me.permissions = none;
    expect(await rotate(f.store, f.live, f.current(), "auto")).toBe("failed");
    expect(f.current()).toMatchObject({
      state: { current: null, failed: true },
      lockedUntil: null,
      dueAt: null,
    });
    if (kind === "api") expect(f.current().state.original).toBe("none");
    else expect(f.guild.setIcon).not.toHaveBeenCalled();
  },
);
it("limita o download do original e recusa URLs fora do CDN", async () => {
  const f = setup();
  f.guild.icon = "abc";
  f.guild.iconURL.mockReturnValueOnce("https://example.org/a.png");
  expect(await captureIcon(f.live)).toBeUndefined();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Response(Buffer.alloc(5242881))),
  );
  expect(await captureIcon(f.live)).toBeUndefined();
});
it("recupera trocas vencidas ao conectar, ignora guildas indisponíveis e encerra o agendador", async () => {
  vi.useFakeTimers();
  const f = setup(2, true);
  const client = Object.assign(new EventEmitter(), {
    isReady: () => true,
    guilds: { cache: new Map([[guildId, f.live]]) },
  });
  const stop = startRotations(client as unknown as Client, f.store, vi.fn());
  client.emit(Events.ClientReady);
  await vi.advanceTimersByTimeAsync(1);
  expect(f.guild.setIcon).toHaveBeenCalledOnce();
  f.guild.available = false;
  await vi.advanceTimersByTimeAsync(60000);
  expect(f.guild.setIcon).toHaveBeenCalledOnce();
  await stop();
  await vi.advanceTimersByTimeAsync(60000);
  expect(f.store.due).toHaveBeenCalledTimes(2);
});

it("suspende a troca se outro administrador substituir o original durante a leitura", async () => {
  const f = setup();
  f.guild.icon = "abc";
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      f.guild.icon = "changed";
      return new Response(new Uint8Array(png));
    }),
  );
  expect(await rotate(f.store, f.live, f.current(), "next")).toBe("conflict");
  expect(f.guild.setIcon).not.toHaveBeenCalled();
  expect(f.store.write).not.toHaveBeenCalled();
});
it("oculta o envio com 12 imagens e mantém os controles de restauração", async () => {
  const f = setup(2, true);
  f.current().state.original = "png";
  f.current().state.items = Array.from({ length: 12 }, (_, i) => ({
    id: String(i),
    name: "Lua " + i,
    format: "png",
  }));
  const page = await f.panel();
  expect(page.text).not.toContain("Adicionar imagem");
  expect(page.text).toContain("12 / 12");
  expect(page.text).toContain("Restaurar original");
  expect((await f.act(page.editReply, "nav-icon", ["fake"])).reply).toHaveBeenCalledOnce();
});
it("rejeita uma imagem com proporções extremas antes de redimensionar", async () => {
  const thin = await sharp({ create: { width: 1, height: 300, channels: 3, background: "green" } })
    .png()
    .toBuffer();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Response(new Uint8Array(thin))),
  );
  expect(await prepareIcon({ ...file, size: thin.length })).toBeUndefined();
});
