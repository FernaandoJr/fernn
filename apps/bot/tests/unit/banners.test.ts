import { afterEach, expect, it, vi } from "vitest";
import { bannerName, downloadBanner, maxBannerBytes } from "../../src/discord/banners.ts";

const file = {
  url: "https://cdn.discordapp.com/ephemeral-attachments/123/456/test.jpeg?ex=abc",
  size: 12,
  contentType: "image/jpeg",
  name: "foto.JPEG",
};
afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  ["JPEG", "jpg", "ffd8ff000000000000000000"],
  ["gif", "gif", "474946383961000000000000"],
  ["webp", "webp", "524946460000000057454250"],
])("confere a assinatura e o nome seguro de %s", async (ext, canonical, hex) => {
  const bytes = Buffer.from(hex, "hex");
  const fetch = vi.fn().mockResolvedValue(new Response(new Uint8Array(bytes)));
  vi.stubGlobal("fetch", fetch);
  const image = { ...file, contentType: "image/" + ext.toLowerCase(), name: "foto." + ext };
  expect(bannerName(image)).toBe("banner." + canonical);
  expect(await downloadBanner(image)).toEqual(bytes);
  expect(fetch).toHaveBeenCalledWith(file.url, {
    redirect: "error",
    signal: expect.any(AbortSignal) as unknown,
  });
});

it("rejeita anexos inválidos sem iniciar o download", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const invalid of [
    { url: "inválido" },
    { url: "https://example.org/attachments/123/456/test.jpeg" },
    { url: "https://cdn.discordapp.com/avatars/123/456/test.jpeg" },
    { url: "https://user@cdn.discordapp.com/attachments/123/456/test.jpeg" },
    { contentType: null },
    { name: "jpeg" },
    { name: "foto.png" },
    { size: maxBannerBytes + 1 },
    { size: 11 },
    { size: 12.5 },
  ])
    expect(await downloadBanner({ ...file, ...invalid })).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  expect(bannerName({ ...file, size: maxBannerBytes })).toBe("banner.jpg");
});

it("descarta respostas sem corpo, incompletas, grandes ou com assinatura incorreta", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const response of [
    new Response(null, { status: 403 }),
    new Response(null),
    new Response("curto"),
    new Response("GIF89a000000"),
    new Response("0123456789012"),
  ]) {
    fetch.mockResolvedValueOnce(response);
    expect(await downloadBanner(file)).toBeUndefined();
  }
});
