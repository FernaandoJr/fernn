import { fileURLToPath } from "node:url";
import sharp, { type OverlayOptions } from "sharp";
import {
  progress,
  type Rank,
  colors,
  height,
  scene,
  spark,
  svg,
  width,
  type Style,
} from "./rank-art.ts";

const fontfile = fileURLToPath(new URL("../../assets/fonts/Outfit.ttf", import.meta.url));
const clean = (s: string) =>
  s
    .toWellFormed()
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ")
    .trim();
const markup = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
export async function textLayer(
  value: string,
  x: number,
  y: number,
  size: number,
  limit: number,
  color: string,
  weight = "Bold",
  right = false,
): Promise<OverlayOptions & { measured: number }> {
  const render = (s: string) =>
    sharp({
      text: {
        text: `<span foreground="${color}">${markup(s)}</span>`,
        rgba: true,
        font: "Outfit " + weight + " " + size,
        fontfile,
      },
    });
  const content = clean(value) || "—";
  let layer = render(content);
  let info = await layer.metadata();
  if (info.width > limit * 1.38 && size >= 50) {
    const parts = [...graphemes.segment(content)].map((g) => g.segment);
    const count = Math.max(1, Math.floor((parts.length * limit) / info.width));
    layer = render(parts.slice(0, count).join("") + "…");
    info = await layer.metadata();
  }
  if (info.width > limit || info.height > size * 1.5)
    layer = layer.resize({ width: limit, height: Math.round(size * 1.5), fit: "inside" });
  const out = await layer.png().toBuffer({ resolveWithObject: true });
  return {
    input: out.data,
    measured: out.info.width,
    left: right ? x - out.info.width : x,
    top: Math.round(y - out.info.height / 2),
  };
}

function frame(c: ReturnType<typeof colors>, ratio: number) {
  const x = 64,
    y = 349,
    length = 1072,
    h = 26;
  const end = x + length * ratio;
  const points = Array.from({ length: c.tier }, (_, i) => {
    const a = (i - (c.tier - 1) / 2) * 0.185;
    return `<path transform="translate(${151 + 104 * Math.sin(a)} ${145 + 104 * Math.cos(a)}) rotate(${-a * 57.3}) scale(.7)" d="${spark}" fill="${c.accent}"/>`;
  }).join("");
  return svg(`<defs>
  <linearGradient id="gain"><stop stop-color="${c.start}"/><stop offset="1" stop-color="${c.accent}"/></linearGradient>
  <linearGradient id="rim" x2=".85" y2="1"><stop stop-color="white"/><stop offset=".48" stop-color="${c.accent}"/><stop offset="1" stop-color="${c.start}"/></linearGradient>
  <clipPath id="track"><rect x="${x}" y="${y}" width="${length}" height="${h}" rx="13"/></clipPath>
 </defs>
 <circle cx="151" cy="145" r="89" stroke="url(#rim)" stroke-width="6" fill="${c.base}"/>
 <circle cx="151" cy="145" r="100" stroke="${c.accent}" stroke-opacity=".32" stroke-width="2" fill="none" stroke-dasharray="180 16 48 40 260 85" transform="rotate(-48 151 145)"/>
 ${points}
 <g fill="none" stroke="${c.accent}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(284 166)">
 <path d="M8 1H32V10Q32 24 20 26Q8 24 8 10Z M8 5H1Q1 18 11 18 M32 5H39Q39 18 29 18 M20 26V33 M12 36H28"/>
 </g>

 <rect x="${x}" y="${y}" width="${length}" height="${h}" rx="13" fill="#ffffff" fill-opacity=".15"/>
 <g clip-path="url(#track)">
 ${ratio > 0 ? `<rect x="${x}" y="${y}" width="${length * ratio}" height="${h}" fill="url(#gain)"/><path d="M${end - 4} 349h4v26h-4Z" fill="white" opacity=".8"/>` : ""}
 </g>
 <rect x="1" y="1" width="1198" height="478" rx="34" fill="none" stroke="#fff" stroke-width="2" stroke-opacity=".14"/>`);
}
const avatarMask = svg('<circle cx="80" cy="80" r="80" fill="white"/>', 160, 160);
export async function portrait(avatar: Buffer | null, c: ReturnType<typeof colors>) {
  if (avatar) {
    try {
      const data = await sharp(avatar, { limitInputPixels: 1024 * 1024 })
        .resize(160, 160)
        .ensureAlpha()
        .composite([{ input: avatarMask, blend: "dest-in" }])
        .png()
        .toBuffer();
      return data;
    } catch {
      /* O emblema local substitui um avatar indisponível. */
    }
  }
  return svg(
    `<circle cx="80" cy="80" r="80" fill="${c.sky}"/><path fill="${c.accent}" transform="translate(74 82) scale(4.8)" d="${spark}"/><path fill="white" transform="translate(117 43) scale(1.6)" d="${spark}"/>`,
    160,
    160,
  );
}
export async function renderRank(rank: Rank, style: Style, avatar: Buffer | null) {
  const p = progress(rank);
  const c = colors(style, p.level);
  const base = style.background
    ? sharp(style.background, { limitInputPixels: width * height }).resize(width, height)
    : sharp({ create: { width, height, channels: 4, background: c.base } });
  const place = await textLayer(p.place, 340, 184, 39, 166, c.accent);
  const divider = place.measured + 371;
  const [photo, ...letters] = await Promise.all([
    portrait(avatar, c),
    textLayer(rank.name, 282, 105, 66, 516, "#ffffff"),
    textLayer(p.xp, divider + 30, 184, 35, 260, "#ffffff", "Medium"),
    textLayer(p.label, 64, 297, 52, 475, "#ffffff"),
    textLayer(p.fraction, 1136, 299, 38, 540, "#faf9ff", "SemiBold", true),
    textLayer(p.next, 64, 420, 32, 908, "#e3e2f2", "Medium"),
    textLayer(p.percent, 1136, 420, 35, 140, c.accent, "Bold", true),
  ]);
  const mask = svg('<rect width="1200" height="480" rx="34" fill="white"/>');
  return base
    .ensureAlpha()
    .composite([
      { input: scene(style, c) },
      { input: frame(c, p.ratio) },
      { input: photo, left: 71, top: 65 },
      place,
      {
        input: svg(
          '<path d="M' +
            divider +
            ' 166V202" stroke="#fff" stroke-opacity=".32" stroke-width="2"/>',
        ),
      },
      ...letters,
      { input: mask, blend: "dest-in" },
    ])
    .png({ compressionLevel: 5 })
    .toBuffer();
}
