import { maxBannerBytes } from "../discord/banners.ts";
import { prepareBackground } from "../discord/rank-assets.ts";

export async function inspect(bytes: Buffer) {
  if (bytes.length < 512 || bytes.length > maxBannerBytes) throw Error("image size");
  const { default: sharp } = await import("sharp");
  const source = sharp(bytes, { animated: true, limitInputPixels: 32_000_000, failOn: "warning" });
  const meta = await source.metadata();
  const height = meta.pageHeight ?? meta.height,
    frames = meta.pages ?? 1;
  if (
    !["gif", "png", "jpeg", "webp"].includes(meta.format) ||
    !meta.width ||
    !height ||
    frames > 150 ||
    meta.width * height * frames > 32_000_000
  )
    throw Error("image format");
  // Decode under the same pixel budget before accepting the original bytes.
  await source.timeout({ seconds: 6 }).resize(1, 1).raw().toBuffer();
  const extension = meta.format === "jpeg" ? "jpg" : meta.format;
  return {
    extension,
    mime: "image/" + meta.format,
    width: meta.width,
    height,
    frames,
    size: bytes.length,
  };
}

export async function webImage(input: Buffer, card: boolean) {
  const { extension } = await inspect(input);
  if (card) return prepareBackground(input);
  if (extension === "gif") return input;
  const { default: sharp } = await import("sharp");
  const bytes = await sharp(input, { limitInputPixels: 32_000_000, failOn: "warning", pages: 1 })
    .autoOrient()
    .resize(1200, 800, { fit: "inside", withoutEnlargement: true })
    .timeout({ seconds: 5 })
    .webp({ quality: 86 })
    .toBuffer();
  return bytes.length >= 512 ? bytes : input;
}
