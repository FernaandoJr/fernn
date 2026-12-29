import sharp, { type OverlayOptions } from "sharp";
import { i18n, type Language } from "../i18n/index.ts";
import { colors, defaultStyle, scene, spark, svg } from "./rank-art.ts";
import { portrait, textLayer } from "./rank-image.ts";
import { levelOf } from "../discord/levels.ts";

const white = "#fffaff";
const gold = "#ffe196";
const silver = "#b5ddff";
const bronze = "#ffb286";
const medals = [gold, silver, bronze];
const backdrop = (level: number) => {
  const palette = colors(defaultStyle, level);
  return sharp({ create: { width: 1200, height: 480, channels: 4, background: palette.base } });
};
const mask: OverlayOptions = {
  input: svg('<rect width="1200" height="480" rx="34" fill="white"/>'),
  blend: "dest-in",
};
async function centered(
  value: string,
  x: number,
  y: number,
  size: number,
  limit: number,
  color: string,
) {
  const layer = await textLayer(value, 0, y, size, limit, color);
  return { ...layer, left: Math.round(x - layer.measured / 2) };
}
function light(x: number, y: number, color: string) {
  return `<circle cx="${x}" cy="${y}" r="89" fill="#100f26" stroke="${color}" stroke-width="6"/><circle cx="${x}" cy="${y}" r="101" fill="none" stroke="${color}" stroke-opacity=".55" stroke-width="2" stroke-dasharray="58 14 108 9"/>`;
}
export type BoardEntry = {
  name: string;
  place: number;
  total: number;
  photo: Buffer | null;
  mine: boolean;
};
const boardBase = "#1a1726";
const muted = "#cac5d9";
const rowHeight = 146;

export async function ranking(entries: BoardEntry[], lng: Language, first: boolean) {
  const c = colors(defaultStyle, 1);
  const leaders = first ? entries.slice(0, 3) : [];
  const rest = entries.slice(leaders.length);
  const start = first ? 770 : 166;
  const height = start + rest.length * rowHeight + 30;
  const headerHeight = first ? 740 : 230;
  const background = await sharp(scene(defaultStyle, c))
    .resize(1200, headerHeight, { fit: "cover", position: "top" })
    .png()
    .toBuffer();
  const layers: OverlayOptions[] = [
    { input: background, top: 0, left: 0 },
    {
      input: svg(
        `<defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="${boardBase}" stop-opacity=".15"/><stop offset=".6" stop-color="${boardBase}" stop-opacity=".56"/><stop offset="1" stop-color="${boardBase}"/></linearGradient></defs><rect width="1200" height="${headerHeight}" fill="url(#fade)"/>`,
        1200,
        headerHeight,
      ),
      top: 0,
      left: 0,
    },
    await textLayer(i18n.t("xpBoard", { lng }), 54, 84, 67, 860, white),
    await textLayer("F E R N N", 1146, 84, 35, 196, gold, "Bold", true),
  ];
  const author = i18n.t("xpAuthor", { lng }).toLocaleUpperCase(lng);
  const level = (e: BoardEntry) => i18n.t("xpLevelShort", { lng, level: levelOf(e.total) });
  const points = (e: BoardEntry) => e.total.toLocaleString(lng) + " XP";
  const face = async (e: BoardEntry, x: number, y: number, size: number) => ({
    input: await sharp(await portrait(e.photo, c))
      .resize(size, size)
      .png()
      .toBuffer(),
    left: x - size / 2,
    top: y - size / 2,
  });
  const slots = leaders.length === 1 ? [600] : leaders.length === 2 ? [385, 815] : [600, 218, 982];
  for (const [i, e] of leaders.entries()) {
    const x = slots[i]!,
      top = e.place === 1;
    const y = top ? 338 : 418,
      r = top ? 116 : 88,
      base = y + r;
    const tone = medals[e.place - 1] ?? silver;
    const crown = top
      ? `<path d="M-36 0L-48 -47L-19 -28L0 -59L19 -28L48 -47L36 0Z" transform="translate(${x} 196)" fill="${gold}"/>`
      : "";
    layers.push(
      {
        input: svg(
          `<circle cx="${x}" cy="${y}" r="${r + 10}" fill="#ffffff" opacity=".14"/><circle cx="${x}" cy="${y}" r="${r}" fill="#160f24" stroke="${tone}" stroke-width="7"/>${crown}`,
          1200,
          740,
        ),
        left: 0,
        top: 0,
      },
      await face(e, x, y, (r - 12) * 2),
      {
        input: svg(`<rect width="104" height="57" rx="29" fill="${tone}"/>`, 104, 57),
        left: x - 52,
        top: base - 28,
      },
      await centered("#" + e.place, x, base, 37, 94, boardBase),
      await centered(e.name, x, base + 75, 53, 346, e.mine ? gold : white),
      await centered(points(e), x, base + 136, 44, 342, tone),
      await centered(level(e), x, base + 186, 38, 320, muted),
    );
    if (e.mine) layers.push(await centered(author, x, base + 231, 30, 265, gold));
  }
  for (const [i, e] of rest.entries()) {
    const y = start + i * rowHeight + rowHeight / 2;
    if (e.mine)
      layers.push({
        input: svg(
          `<rect x="2" y="2" width="1140" height="132" rx="26" stroke="${gold}" stroke-width="3" stroke-opacity=".26" fill="${gold}" fill-opacity=".10"/>`,
          1144,
          136,
        ),
        left: 28,
        top: y - 68,
      });
    const color = e.mine ? gold : white;
    const name = await textLayer(e.name, 240, y, 50, e.mine ? 310 : 433, color, "SemiBold");
    layers.push(
      await centered(e.place.toLocaleString(lng), 88, y, 44, 98, e.mine ? gold : muted),
      await face(e, 174, y, 86),
      name,
      await textLayer(level(e), 843, y, 41, 151, muted, "Medium", true),
      await textLayer(points(e), 1140, y, 44, 270, color, "SemiBold", true),
    );
    if (e.mine) layers.push(await textLayer(author, 260 + name.measured, y, 31, 115, gold));
  }
  layers.push({
    input: svg(`<rect width="1200" height="${height}" rx="34" fill="white"/>`, 1200, height),
    blend: "dest-in",
  });
  return sharp({ create: { width: 1200, height, channels: 4, background: boardBase } })
    .composite(layers)
    .png({ compressionLevel: 4 })
    .toBuffer();
}
export async function celebrate(name: string, level: number, lng: Language, photo: Buffer | null) {
  const c = colors(defaultStyle, level);
  const confetti = Array.from({ length: 30 }, (_, i) => {
    const x = ((i * 353) % 1160) + 20,
      y = ((i * 127) % 440) + 20;
    if (x < 800 && y > 65 && y < 416) return "";
    return `<path transform="translate(${x} ${y}) rotate(${i * 29}) scale(${i % 3 === 0 ? 1.2 : 0.6})" d="${spark}" fill="${i % 2 === 0 ? gold : c.accent}"/>`;
  }).join("");
  return backdrop(level)
    .composite([
      { input: scene(defaultStyle, c) },
      {
        input: svg(`${confetti}${light(168, 237, c.accent)}
 <path d="M112 122L168 82L224 122M130 137L168 110L206 137" stroke="${gold}" fill="none" stroke-width="10" stroke-linecap="round"/>
 <rect x="302" y="87" width="416" height="62" rx="31" fill="${c.accent}"/>`),
      },
      { input: await portrait(photo, c), left: 88, top: 157 },
      await centered(i18n.t("xpCelebration", { lng }), 510, 118, 36, 380, c.base),
      await textLayer(name, 302, 222, 78, 534, white),
      await textLayer(i18n.t("levelNumber", { lng, level }), 302, 329, 77, 700, c.accent),
      mask,
    ])
    .png()
    .toBuffer();
}
export async function chart(values: number[], start: number, lng: Language) {
  const max = Math.max(...values, 1);
  const c = colors(defaultStyle, 25);
  const step = 1070 / values.length;
  const bars = values
    .map((v, i) => {
      const h = v ? Math.max(4, (228 * v) / max) : 2;
      const w = Math.min(75, step * 0.78);
      return `<rect x="${65 + (i + 0.5) * step - w / 2}" y="${373 - h}" width="${w}" height="${h}" rx="${Math.min(9, w / 2)}" fill="${!v ? "#405374" : v === max ? gold : "url(#bar)"}"/>`;
    })
    .join("");
  const date = (day: number) =>
    new Date(day * 86400000).toLocaleDateString(lng, {
      timeZone: "UTC",
      day: "numeric",
      month: "short",
    });
  const sum = values.reduce((a, b) => a + b, 0);
  return backdrop(25)
    .composite([
      { input: scene(defaultStyle, c) },
      {
        input:
          svg(`<defs><linearGradient id="bar" x2="0" y2="1"><stop stop-color="#82f4ec"/><stop offset="1" stop-color="#497bff"/></linearGradient></defs>
 <rect width="1200" height="480" fill="#080f28" opacity=".68"/>
 <path d="M65 145H1135M65 259H1135M65 373H1135" stroke="#a4ccff" stroke-width="2" opacity=".21" stroke-dasharray="6 6"/>${bars}`),
      },
      await textLayer(i18n.t("xpEarned", { lng, days: values.length }), 65, 72, 43, 700, white),
      await textLayer("+" + sum.toLocaleString(lng) + " XP", 1135, 72, 46, 360, gold, "Bold", true),
      await textLayer(date(start), 65, 424, 32, 300, silver),
      await textLayer(date(start + values.length - 1), 1135, 424, 32, 300, silver, "Bold", true),
      mask,
    ])
    .png()
    .toBuffer();
}
