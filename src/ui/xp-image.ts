import sharp, { type OverlayOptions } from "sharp";
import { i18n, type Language } from "../i18n/index.ts";
import { colors, defaultStyle, scene, spark, svg } from "./rank-art.ts";
import { portrait, textLayer } from "./rank-image.ts";
import { levelOf } from "../discord/levels.ts";

type Entry = { name: string; place: number; total: number; photo: Buffer | null };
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
export async function podium(entries: Entry[], lng: Language) {
  const c = colors(defaultStyle, 1);
  const layers: OverlayOptions[] = [
    { input: scene(defaultStyle, c) },
    { input: svg('<rect width="1200" height="480" fill="#080824" opacity=".45"/>') },
  ];
  const slots = entries.length === 1 ? [600] : entries.length === 2 ? [385, 815] : [600, 218, 982];
  for (const [i, entry] of entries.slice(0, 3).entries()) {
    const x = slots[i]!,
      top = entry.place === 1,
      y = top ? 144 : 194;
    const color = medals[entry.place - 1]!;
    const crown = top
      ? `<path d="M-30 0L-37 -30L-14 -17L0 -38L14 -17L37 -30L30 0Z" transform="translate(${x} 51)" fill="${gold}"/>`
      : "";
    layers.push(
      {
        input:
          svg(`<rect x="${x - 180}" y="${y + 56}" width="360" height="320" rx="30" fill="#0c1027"/>
    <rect x="${x - 180}" y="${y + 56}" width="360" height="320" rx="30" fill="${color}" fill-opacity=".12" stroke="${color}" stroke-opacity=".44" stroke-width="2"/>
    ${light(x, y, color)}${crown}`),
      },
      { input: await portrait(entry.photo, c), left: x - 80, top: y - 80 },
      {
        input: svg(
          `<rect x="${x - 50}" y="${y + 66}" width="100" height="50" rx="24" fill="${color}"/>`,
        ),
      },
      await centered("#" + entry.place, x, y + 91, 32, 88, "#17152a"),
      await centered(entry.name, x, y + 155, 42, 318, white),
      await centered(entry.total.toLocaleString(lng) + " XP", x, y + 210, 39, 310, color),
      await centered(
        i18n.t("levelNumber", { lng, level: levelOf(entry.total) }),
        x,
        y + 256,
        28,
        297,
        "#d8d5e9",
      ),
    );
  }
  return backdrop(1)
    .composite([...layers, mask])
    .png()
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
