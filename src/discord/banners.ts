import type { Attachment } from "discord.js";
export const maxBannerBytes = 5 * 1024 * 1024;
export type BannerUpload = Pick<Attachment, "url" | "size" | "contentType" | "name">;

const types = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
]);

export function bannerName(file: BannerUpload) {
  if (
    !file.contentType ||
    !Number.isSafeInteger(file.size) ||
    file.size < 12 ||
    file.size > maxBannerBytes ||
    !URL.canParse(file.url)
  )
    return;
  const url = new URL(file.url);
  if (
    url.origin !== "https://cdn.discordapp.com" ||
    url.username ||
    url.password ||
    !/^\/(?:ephemeral-)?attachments\/\d+\/\d+\/[^/]+$/.test(url.pathname)
  )
    return;
  const ext = types.get(file.contentType.toLowerCase());
  if (
    !ext ||
    !file.name.includes(".") ||
    file.name
      .split(".")
      .at(-1)
      ?.toLowerCase()
      .replace(/^jpeg$/, "jpg") !== ext
  )
    return;
  return "banner." + ext;
}

function signature(bytes: Buffer) {
  if (
    bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
    bytes.toString("latin1", 12, 16) === "IHDR"
  )
    return "banner.png";
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "banner.jpg";
  if (/^GIF8[79]a$/.test(bytes.toString("latin1", 0, 6))) return "banner.gif";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP")
    return "banner.webp";
}

export async function downloadBanner(file: BannerUpload) {
  const name = bannerName(file);
  if (!name) return;
  const response = await fetch(file.url, { redirect: "error", signal: AbortSignal.timeout(10000) });
  if (!response.ok || !response.body) return;
  const reader = response.body.getReader();
  const bytes = Buffer.alloc(file.size);
  let offset = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (offset + chunk.value.length > file.size) {
      await reader.cancel();
      return;
    }
    bytes.set(chunk.value, offset);
    offset += chunk.value.length;
  }
  if (offset !== file.size || signature(bytes) !== name) return;
  return bytes;
}
