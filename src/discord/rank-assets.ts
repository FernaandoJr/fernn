import { downloadBanner, type BannerUpload } from "./banners.ts";
import { width, height } from "../ui/rank-art.ts";

// Somente PNG estático gerado por displayAvatarURL. Uma falha deixa o emblema local.
export async function rankAvatar(url: string) {
  if (
    !/^https:\/\/cdn\.discordapp\.com\/(?:avatars\/\d+\/(?:a_)?[a-f0-9]+|embed\/avatars\/\d+)\.png(?:\?size=256)?$/.test(
      url,
    )
  )
    return null;
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(3000) });
  if (!response.ok || !response.body) return null;
  const reader = response.body.getReader();
  const parts: Buffer[] = [];
  let size = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > 1024 * 1024) {
      await reader.cancel();
      return null;
    }
    parts.push(Buffer.from(chunk.value));
  }
  const bytes = Buffer.concat(parts);
  return bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ? bytes : null;
}
export async function rankBackground(upload: BannerUpload) {
  const bytes = await downloadBanner(upload);
  if (!bytes) return;
  return prepareBackground(bytes);
}
export async function prepareBackground(bytes: Buffer) {
  const { default: sharp } = await import("sharp");
  const source = sharp(bytes, { limitInputPixels: 24000000, failOn: "warning", pages: 1 });
  const meta = await source.metadata();
  if (!["png", "jpeg", "webp", "gif"].includes(meta.format)) return;
  // Gravar só o primeiro quadro, sem metadados e já na proporção da arte final.
  const image = await source
    .autoOrient()
    .resize(width, height, { fit: "cover", position: "centre" })
    .flatten({ background: "#121122" })
    .timeout({ seconds: 6 })
    .webp({ quality: 88 })
    .toBuffer();
  if (image.length >= 512 && image.length <= 1024 * 1024) return image;
}
