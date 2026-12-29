import { createHash } from "node:crypto";
import { GuildFeature, type Guild } from "discord.js";
import { downloadBanner, maxBannerBytes, type BannerUpload } from "./banners.ts";
import type { IconFormat } from "../database/icons.ts";

export const animated = (guild: Guild) => guild.features.includes(GuildFeature.AnimatedIcon);

export async function prepareIcon(file: BannerUpload) {
  const input = await downloadBanner(file);
  if (!input) return;
  const { default: sharp } = await import("sharp");
  const image = sharp(input, { animated: true, limitInputPixels: 32000000, failOn: "warning" });
  const metadata = await image.metadata();
  const frames = metadata.pages ?? 1;
  const height = metadata.pageHeight ?? metadata.height;
  const width = metadata.width;
  if (
    frames > 150 ||
    height * width * frames > 32000000 ||
    Math.max(width, height) > 16 * Math.min(width, height)
  )
    return;
  const format: IconFormat = frames > 1 ? "gif" : "png";
  const size = format === "gif" ? Math.min(512, Math.floor(Math.sqrt(24000000 / frames))) : 1024;
  const square = image
    .autoOrient()
    .resize(size, size, { fit: "cover", position: "centre" })
    .timeout({ seconds: 10 });
  const bytes = await (format === "gif" ? square.gif() : square.png()).toBuffer();
  if (bytes.length > maxBannerBytes) return;
  const id = createHash("sha256").update(bytes).digest("hex");
  return { bytes, id, format };
}

// Copiar o arquivo do CDN antes de trocar. Nunca depender da URL antiga para restaurar.
export async function captureIcon(guild: Guild) {
  if (!guild.icon) return { format: "none" as const, bytes: null };
  const format = guild.icon.startsWith("a_") ? "gif" : "png";
  const url = guild.iconURL({ extension: format, size: 1024, forceStatic: format === "png" });
  if (!url || !url.startsWith("https://cdn.discordapp.com/icons/" + guild.id + "/")) return;
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10000) });
  if (!response.ok || !response.body) return;
  const chunks: Buffer[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBannerBytes) {
      await reader.cancel();
      return;
    }
    chunks.push(Buffer.from(value));
  }
  const bytes = Buffer.concat(chunks);
  const { default: sharp } = await import("sharp");
  const meta = await sharp(bytes).metadata();
  if (meta.format !== format) return;
  return { format: format as IconFormat, bytes };
}
