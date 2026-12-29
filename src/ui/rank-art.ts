import { i18n, type Language } from "../i18n/index.ts";
import { levelOf, threshold } from "../discord/levels.ts";
export const themes = [
  "auto",
  "moon",
  "lagoon",
  "azure",
  "sakura",
  "ember",
  "gold",
  "minimal",
] as const;
export type Theme = (typeof themes)[number];
export type Style = { theme: Theme; accent: string | null; background: Buffer | null };
export const defaultStyle: Style = { theme: "auto", accent: null, background: null };
export const width = 1200,
  height = 480;
export function svg(body: string, w = width, h = height) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`,
  );
}
// Céu, horizonte, pico iluminado, sombra, base, início e fim da barra.
const palettes = {
  moon: ["#211957", "#bc83ee", "#debeff", "#684da4", "#100f25", "#9b74ff", "#f3b9ff"],
  lagoon: ["#08324b", "#55dcc6", "#bcffed", "#19758b", "#081921", "#13bba9", "#a0ffcf"],
  azure: ["#10285b", "#67beff", "#cfedff", "#2c60a7", "#09122a", "#4787ff", "#86edff"],
  sakura: ["#45235e", "#ff98b6", "#ffe3e8", "#a8497c", "#210f29", "#ff6f9b", "#ffcfdd"],
  ember: ["#46203a", "#ff9059", "#ffe2ac", "#bb5045", "#210f1c", "#fe6644", "#ffcc84"],
  gold: ["#402839", "#ffc460", "#ffefb9", "#ae6230", "#1b1118", "#ff953d", "#ffec9c"],
  minimal: ["#181d2d", "#3a4760", "#e6eeff", "#536783", "#101522", "#97aacd", "#e2edff"],
} as const;
export function colors(style: Style, level: number) {
  const tier = [10, 25, 50, 75, 100].filter((n) => level >= n).length;
  const auto = (["moon", "lagoon", "azure", "sakura", "ember", "gold"] as const)[tier]!;
  const theme = style.theme === "auto" ? auto : style.theme;
  const [sky, light, peak, rock, base, start, end] = palettes[theme];
  const custom = style.accent && /^#[0-9a-f]{6}$/i.test(style.accent) ? style.accent : null;
  const accent = custom
    ? "#" +
      [1, 3, 5]
        .map((i) => Math.round(122 + parseInt(custom.slice(i, i + 2), 16) * 0.52).toString(16))
        .join("")
    : end;
  return { theme, sky, light, peak, rock, base, start: custom ?? start, accent, tier };
}
type Colors = ReturnType<typeof colors>;
export const spark = "M0 -12 Q1 -1 10 0 Q1 1 0 12 Q-1 1 -10 0 Q-1 -1 0 -12";
function scenery(c: Colors) {
  switch (c.theme) {
    case "gold":
      return `<g fill="none" stroke="${c.peak}" stroke-width="1.5">
  <circle cx="953" cy="152" r="125" opacity=".45"/><circle cx="953" cy="152" r="151" stroke-width="5" stroke-dasharray="1 11" opacity=".75"/>
  <path d="M953 12l8 15-8 15-8-15Z M828 19v60M1078 19v60" fill="${c.peak}"/>
  <path d="${spark}" transform="translate(828 80)" fill="white"/><path d="${spark}" transform="translate(1078 80)" fill="white"/></g>`;
    case "lagoon":
      return `<defs><linearGradient id="boreal" x2=".15" y2="1"><stop stop-color="#6affe9" stop-opacity="0"/><stop offset=".82" stop-color="#55ffbb" stop-opacity=".65"/><stop offset="1" stop-color="#fff" stop-opacity=".25"/></linearGradient></defs>
 <path fill="url(#boreal)" d="M236 157 C720 104 737 10 808 36 C864 60 742 100 973 48 S1160 84 1240 82 V-80H236Z"/>
 <path fill="url(#boreal)" opacity=".7" d="M201 202 Q768 47 810 71 Q881 107 1220 23V-70H201Z"/>`;
    case "ember":
      return `<g stroke="${c.sky}" stroke-width="5" opacity=".8">
 <path d="M858 109h185 M860 124h185 M855 139h190 M854 154h191 M858 169h185 M865 184h170"/>
 </g>`;
    default:
      return "";
  }
}

function blossom() {
  const petals = Array.from(
    { length: 5 },
    (_, n) =>
      `<path transform="rotate(${n * 72})" d="M0 0C-15-12-10-23-3-24L0-19 4-25C14-22 14-10 0 0" />`,
  ).join("");
  const clusters = [
    [1040, 47, 0.63],
    [1067, 32, 0.81],
    [1113, 61, 0.62],
    [1138, 66, 0.42],
    [1124, 21, 1.1],
    [1155, 23, 0.7],
    [1181, 26, 0.8],
    [1163, 67, 0.82],
    [1189, 81, 0.53],
    [1136, 92, 0.5],
    [1018, 32, 0.4],
    [1084, 13, 0.48],
  ];
  return `<path fill="#371635" d="M1200 0H1157L1118 22 1020 48 1114 31 1096 68 1129 27 1181 20 1154 49 1139 91 1162 55 1200 36Z"/>
 ${clusters.map(([x, y, s], i) => `<g transform="translate(${x} ${y}) scale(${s}) rotate(${i * 31})" fill="${["#ec6c9c", "#ffc8df", "#ff9abb"][i % 3]}">${petals}<circle r="5" fill="#ffdd9e"/></g>`).join("")}
 <path fill="#ffdcea" d="M733 51q-6-14 15-10-4 12-15 10 M1039 115q2-13 19-12-4 16-19 12 M1104 178q5-19 17-16-1 16-17 16 M1140 139q-13-1-13-16 15 1 13 16 M845 87q0-11 12-13 0 12-12 13 M950 220q0-14 16-10-5 10-16 10"/>`;
}
// Silhuetas em camadas. A mesma cena sempre produz o mesmo cartão.
function landscape(c: Colors) {
  let seed = 359;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const stars = Array.from({ length: 96 + c.tier * 14 }, (_, i) => {
    const x = Math.round(345 + random() * 855),
      y = Math.round(random() * 219);
    return i % 14 === 0
      ? `<path transform="translate(${x} ${y}) scale(.55)" d="${spark}"/>`
      : `<circle cx="${x}" cy="${y}" r="${i % 4 === 0 ? 1.65 : 1}" opacity="${0.3 + random() * 0.7}"/>`;
  }).join("");
  function forest(y: number, color: string, size: number) {
    let line = "",
      trees = "";
    for (let x = 480; x <= 1220; x += 6) {
      const ground = Math.round(
        y - 42 * Math.cos(x / 99) - Math.max(0, x - 1030) * 0.27 + random() * 3,
      );
      line += "L" + x + " " + ground;
      const s = (size * (0.26 + random() * 0.88)).toFixed(2);
      trees += `<path transform="translate(${x} ${ground}) scale(${s})" d="M0 -65 L-5 -46 L-2 -48 L-9 -34 L-4 -36 L-12 -19 L-6 -22 L-15 -4 L-1 -7 V4 H1 V-7 L15 -4 L7 -21 L12 -18 L4 -36 L9 -34 L2 -48 L5 -46Z"/>`;
    }
    return `<g fill="${color}"><path d="M480 480${line}V480Z"/>${trees}</g>`;
  }
  const trails = Array.from(
    { length: 1 + Math.floor(c.tier / 2) },
    (_, i) =>
      `<g transform="translate(${648 + i * 215} ${96 - (i % 2) * 28})"><path d="M0 0 L114 -54 L3 1Z" fill="url(#tail)"/><path d="${spark}" transform="scale(.5)" fill="white"/></g>`,
  ).join("");
  return `<defs>
 <linearGradient id="dusk" x2="0" y2="1"><stop stop-color="${c.sky}"/><stop offset=".49" stop-color="${c.light}"/><stop offset=".95" stop-color="${c.base}"/></linearGradient>
 <linearGradient id="ice" x2=".2" y2="1"><stop stop-color="${c.peak}"/><stop offset="1" stop-color="${c.rock}"/></linearGradient>
 <linearGradient id="tail"><stop stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
 <radialGradient id="halo"><stop stop-color="${c.peak}"/><stop offset="1" stop-color="${c.light}" stop-opacity="0"/></radialGradient>
 </defs>
 <rect width="1200" height="480" fill="url(#dusk)"/>
 <g fill="white">${stars}</g>${trails}
 <circle cx="953" cy="152" r="244" fill="url(#halo)"/>
 <circle cx="953" cy="152" r="98" fill="none" stroke="${c.peak}" stroke-opacity=".45"/>
 <circle cx="953" cy="152" r="83" fill="#fffcf3"/>
 ${scenery(c)}
 <g fill="${c.peak}" opacity=".5">
 <path d="M672 129 L748 119 777 120 840 115 807 121 884 120 759 128Z"/>
 <path d="M1010 121 L1070 111 1146 109 1112 115 1210 111 1210 116Z"/>
 <path d="M553 175 L717 155 657 167 825 159 696 173Z"/>
 </g>
 <path fill="${c.rock}" opacity=".65" d="M300 220 L536 129 590 157 662 134 747 198 818 164 999 218 1094 145 1120 157 1190 97 1210 108 V430H300Z"/>
 <path fill="${c.rock}" d="M425 259 L672 170 706 181 742 149 782 175 866 120 890 127 937 89 980 139 1007 148 1053 192 1105 168 1192 226 1210 231V433H425Z"/>
 <path fill="url(#ice)" d="M640 244 L742 149 727 179 738 174 709 214 736 204 708 230Z M688 245 L784 174 850 132 866 120 890 127 937 89 912 137 897 144 897 163 869 184 887 147 854 174 842 168 795 206 807 185Z M909 181 L937 104 943 135 934 130 924 162Z M937 89 L986 140 1007 148 1053 192 997 156 977 152 953 128Z M1020 229 L1105 168 1092 190 1073 198 1076 204Z"/>
 <path fill="${c.sky}" opacity=".72" d="M440 262 L660 208 722 237 830 189 811 207 893 164 868 202 987 157 1029 207 1220 116 V450H440Z"/>
 <path fill="${c.light}" opacity=".34" d="M444 244 Q666 230 770 248 T1150 208 L1210 191V450H444Z"/>
 ${forest(271, c.sky, 0.65)}
 ${forest(318, c.base, 1.14)}
 <path d="M1161 303v-121m-7 18 7-48 8 48-5-3 11 21-10-4 18 26-14-5 23 36-21-7 25 37h-71l26-38-19 6 23-35-11 5 13-26-9 5 10-21Z" fill="${c.base}"/>
 ${c.theme === "sakura" ? blossom() : ""}`;
}
export function scene(style: Style, c: Colors) {
  const custom = !!style.background;
  return svg(`<defs>
 <linearGradient id="side"><stop stop-color="${c.base}"/><stop offset=".36" stop-color="${c.base}" stop-opacity=".94"/><stop offset=".63" stop-color="${c.base}" stop-opacity="${custom ? 0.66 : 0.18}" /><stop offset=".77" stop-color="${c.base}" stop-opacity="${custom ? 0.23 : 0}"/><stop offset="1" stop-color="${c.base}" stop-opacity=".04"/></linearGradient>
 <linearGradient id="floor" x2="0" y2="1"><stop offset=".28" stop-color="${c.base}" stop-opacity="0"/><stop offset=".63" stop-color="${c.base}" stop-opacity="${custom ? 0.78 : 0.84}"/><stop offset="1" stop-color="${c.base}"/></linearGradient>
 <radialGradient id="light"><stop stop-color="${c.start}" stop-opacity=".27"/><stop offset="1" stop-color="${c.start}" stop-opacity="0"/></radialGradient>
 </defs>
 ${custom ? "" : style.theme === "minimal" ? `<rect width="1200" height="480" fill="${c.sky}"/><circle cx="1090" cy="0" r="510" fill="url(#light)"/>` : landscape(c)}
 <rect width="1200" height="480" fill="url(#side)"/><rect width="1200" height="480" fill="url(#floor)"/>
 <circle cx="90" cy="120" r="305" fill="url(#light)"/>`);
}

export type Rank = { name: string; total: number; rank: number | null; lng: Language };

export function progress(rank: Rank) {
  const { lng, total } = rank;
  const level = levelOf(total);
  const needed = threshold(level + 1) - threshold(level);
  const earned = total - threshold(level);
  const label = i18n.t("levelNumber", { lng, level });
  const next = i18n.t("levelNext", { lng, amount: needed - earned, level: level + 1 });
  const place = rank.rank ? "#" + rank.rank.toLocaleString(lng) : "—";
  const xp = total.toLocaleString(lng) + " XP";
  const ratio = earned / needed;
  const percent = Math.floor((earned * 100) / needed) + "%";
  const fraction = earned.toLocaleString(lng) + " / " + needed.toLocaleString(lng) + " XP";
  const description = [rank.name, place, label, xp, fraction, percent, next].join(" · ");
  return { level, label, next, place, xp, ratio, percent, fraction, description };
}
