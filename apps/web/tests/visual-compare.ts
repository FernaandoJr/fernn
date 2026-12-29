import { layout } from "./visual-layout";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
  font: string;
  weight: string;
  radius: string;
  bg: string;
  color: string;
};
type Boxes = Record<string, Box | undefined>;
type Baseline = {
  url: string;
  version: string;
  data: Record<string, { hash: string; captured: string; boxes: Boxes }>;
};
const folder = "test-results/audit/";
const reference = "tests/reference/";
const dimensions = ["x", "y", "width", "height"] as const;
const options = { threshold: 0.1 };
const limit = 0.005;
function compare(a: PNG, b: PNG, offset: number, x: number, y: number, w: number, h: number) {
  const left = new PNG({ width: w, height: h }),
    right = new PNG({ width: w, height: h });
  a.bitblt(left, 0, offset, w, h, 0, 0);
  b.bitblt(right, x, y, w, h, 0, 0);
  return pixelmatch(left.data, right.data, null, w, h, options) / (w * h);
}
function read(buf: Buffer) {
  const raw = PNG.sync.read(buf);
  const image = new PNG(raw);
  image.data = raw.data;
  return image;
}
function images(name: string, source: Buffer, expected: PNG, actual: PNG) {
  const { width, height } = actual;
  writeFileSync(folder + name + "-reference.png", source);
  const overlay = new PNG({ width, height }),
    diff = new PNG({ width, height });
  for (let i = 0; i < overlay.data.length; i++)
    overlay.data[i] = (actual.data[i]! + expected.data[i]!) / 2;
  const delta = pixelmatch(expected.data, actual.data, diff.data, width, height, options);
  for (const [tag, picture] of [
    ["overlay", overlay],
    ["diff", diff],
  ] as const)
    writeFileSync(folder + name + "-" + tag + ".png", PNG.sync.write(picture, { deflateLevel: 2 }));
  return delta / (width * height);
}
export function audit(browser: string) {
  const base = JSON.parse(readFileSync(reference + "baseline.json", "utf8")) as Baseline;
  const errors: string[] = [];
  const results = [];
  if (base.version !== browser) errors.push("Chromium " + browser + " vs " + base.version);
  if (Object.keys(base.data).length !== 46) errors.push("Incomplete reference");
  for (const [name, ref] of Object.entries(base.data)) {
    const theme = name.startsWith("light") ? "light" : "dark";
    const file = name.includes("-repeat") ? theme + "1440" : name;
    const source = readFileSync(reference + file + ".png");
    if (createHash("sha256").update(source).digest("hex") !== ref.hash)
      throw Error(name + " reference changed");
    const expected = read(source),
      actual = read(readFileSync(folder + name + ".png"));
    if (expected.width !== actual.width || expected.height !== actual.height)
      throw Error(name + " viewport");
    const { boxes: current } = JSON.parse(readFileSync(folder + name + ".json", "utf8")) as {
      boxes: Boxes;
    };
    const { targets, regions } = layout(name, actual);
    const deltas: Record<string, number> = {},
      pixels: Record<string, number> = {};
    for (const [key, target] of Object.entries(targets)) {
      const box = current[key];
      if (!box) {
        errors.push(name + " missing " + key);
        continue;
      }
      for (const [index, field] of dimensions.entries()) {
        const value = target.box[index]!;
        // Zero dimensions are content-dependent (e.g. the height of a menu).
        if (!value && (field === "width" || field === "height")) continue;
        const d = Math.abs(value - box[field]);
        deltas[key + "." + field] = d;
        if (d > 2) errors.push(name + " " + key + "." + field + " " + d);
      }
      for (const keyStyle of ["font", "weight", "radius"] as const) {
        const value = target[keyStyle];
        if (
          value !== undefined &&
          box[keyStyle] !== String(value) + (keyStyle === "weight" ? "" : "px")
        )
          errors.push(name + " " + key + "." + keyStyle + " " + box[keyStyle] + " vs " + value);
      }
      if (box.x < -0.5 || box.x + box.width > actual.width + 0.5)
        errors.push(name + " cropped " + key);
    }
    for (const key of ["tabs", "theme", "sidebar", "menu", "dialog"])
      if (!targets[key] && current[key]) errors.push(name + " unexpected " + key);

    // Keep the external full-page reference separate from the Fernn control samples.
    const controls = read(readFileSync(reference + "design/" + file + ".png"));
    const sidebar = name.endsWith("-stores")
      ? read(readFileSync(folder + name + "-closed.png"))
      : actual;
    let offset = 0;
    for (const [key, [x, y, w, h]] of Object.entries(regions)) {
      const image = key.startsWith("search") || key === "sidebarEdge" ? sidebar : actual;
      const width = Math.floor(w),
        height = Math.floor(h);
      const ratio = compare(controls, image, offset, Math.round(x), Math.round(y), width, height);
      pixels[key] = ratio;
      if (ratio > limit)
        errors.push(name + " " + key + " pixels " + (100 * ratio).toFixed(3) + "%");
      offset += height;
    }
    if (offset !== controls.height) errors.push(name + " sample height");
    const full = images(name, source, expected, actual);
    results.push({
      name,
      theme,
      width: actual.width,
      sha256: ref.hash,
      fullPageDifference: full,
      pixels,
      deltas,
    });
  }
  writeFileSync(
    folder + "report.json",
    JSON.stringify(
      { browser, url: base.url, threshold: options.threshold, limit, errors, results },
      null,
      2,
    ),
  );
  const rows = results.map((r) => {
    const controls = Object.values(r.pixels);
    return (
      "| " +
      r.name +
      " | " +
      Math.max(...Object.values(r.deltas)).toFixed(2) +
      " px | " +
      (controls.length ? (100 * Math.max(...controls)).toFixed(3) + "%" : "Geometria") +
      " | " +
      (r.fullPageDifference * 100).toFixed(2) +
      "% | " +
      [
        ["Referência", "-reference"],
        ["Fernn", ""],
        ["Sobreposição", "-overlay"],
        ["Diferenças", "-diff"],
      ]
        .map(([title, suffix]) => "[" + title + "](" + r.name + suffix + ".png)")
        .join(" · ") +
      " |"
    );
  });
  writeFileSync(
    folder + "README.md",
    [
      "# Auditoria visual da Fernn",
      "",
      "O limite por recorte é de 0,5% e o limite geométrico é de 2 px. A imagem inteira inclui as diferenças de texto, avatar e dados de cada produto.",
      "",
      "A geometria e os recortes seguem o design da Fernn. A comparação da página inteira preserva as referências externas do Shadcn UI Kit.",
      "",
      "A busca usa a largura dos itens do menu. Os recortes do ícone e do contorno acompanham o alinhamento.",
      "",
      "Em light-stores e dark-stores, o seletor cobre a busca. A geometria e a imagem integral usam a lista aberta. A borda lateral e a busca usam as capturas stores-closed após Esc.",
      "",
      "| Estado | Desvio máximo | Pior recorte | Página inteira | Imagens |",
      "| --- | --- | --- | --- | --- |",
      ...rows,
      "",
      "Veja report.json para consultar cada medição.",
    ].join("\n"),
  );
  return errors;
}
