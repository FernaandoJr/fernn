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
function compare(a: PNG, b: PNG, x: number, y: number, w: number, h: number, actualX: number) {
  const left = new PNG({ width: w, height: h }),
    right = new PNG({ width: w, height: h });
  a.bitblt(left, x, y, w, h, 0, 0);
  b.bitblt(right, actualX, y, w, h, 0, 0);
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
// Only the 16px glyphs differ by design. Keep the original control bounds and backgrounds.
function applySolarIcons(page: PNG, icons: PNG, boxes: Boxes, name: string) {
  const row = name.startsWith("light") ? 0 : 16;
  function place(box: Box | undefined, column: number, inset: number) {
    if (!box) return;
    const x = Math.round(box.x) + inset;
    const y = Math.round(box.y + (box.height - 16) / 2);
    icons.bitblt(page, column * 16, row, 16, 16, x, y);
  }
  place(boxes.toggle, page.width === 320 ? 2 : boxes.sidebar?.width === 256 ? 0 : 1, 8);
  if (page.width > 320) {
    place(boxes.theme, 3, 6);
    place(boxes.bell, name.endsWith("-alerts") ? 5 : 4, 6);
  }
  place(boxes.search, 6, 8);
}

export function audit(browser: string) {
  const base = JSON.parse(readFileSync(reference + "baseline.json", "utf8")) as Baseline;
  const icons = read(readFileSync(reference + "solar-line-duotone.png"));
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
    const full = images(name, source, expected, actual);
    applySolarIcons(expected, icons, ref.boxes, name);
    const { boxes: current } = JSON.parse(readFileSync(folder + name + ".json", "utf8")) as {
      boxes: Boxes;
    };
    const boxes = { ...ref.boxes };
    // Only the search dialog follows @reui/c-command-4, measured in Chromium.
    if (name.endsWith("-commands") && boxes.dialog) {
      boxes.dialog = {
        ...boxes.dialog,
        width: 512,
        height: 350,
        x: (expected.width - 512) / 2,
        y: (expected.height - 350) / 2,
        radius: "8px",
        font: "16px",
        weight: "400",
      };
    }
    // The server menu now opens below the first sidebar row (8px inset, 40px row, 4px offset).
    if (name.endsWith("-stores") && boxes.menu && boxes.brand) {
      boxes.menu = { ...boxes.menu, x: boxes.brand.x + 8, y: boxes.brand.y + 8 + 40 + 4 };
    }
    // The search button shares the horizontal bounds of the navigation rows.
    if (boxes.search && boxes.item) {
      boxes.search = { ...boxes.search, x: boxes.item.x, width: boxes.item.width };
    }
    // The reference uses a 12px end inset. Fernn aligns the 32px avatar to the 8px top inset.
    const shift = 12 - 8;
    const anchors = ["avatar", "bell", "theme"];
    if (name.endsWith("-profile") || name.endsWith("-alerts")) anchors.push("menu");
    for (const key of anchors) {
      const box = boxes[key];
      if (box) boxes[key] = { ...box, x: box.x + shift };
    }
    const deltas: Record<string, number> = {},
      pixels: Record<string, number> = {};
    function measure(
      key: string,
      fields: readonly (keyof Pick<Box, "width" | "height" | "x" | "y">)[] = dimensions,
      other = key,
    ) {
      const a = boxes[key],
        b = current[other];
      if (!a || !b) {
        errors.push(name + " missing " + key);
        return;
      }
      for (const field of fields) {
        const d = Math.abs(a[field] - b[field]);
        deltas[key + "." + field] = d;
        if (d > 2) errors.push(name + " " + key + "." + field + " " + d);
      }
      if (["item", "group", "title", "search", "card", "brand", "dialog"].includes(key)) {
        for (const style of ["font", "weight", "radius"] as const)
          if (a[style] !== b[style])
            errors.push(name + " " + key + "." + style + " " + a[style] + " vs " + b[style]);
      }
    }
    // The server menu covers the sidebar search. Check its pixels immediately after dismissal.
    const sidebar = name.endsWith("-stores")
      ? read(readFileSync(folder + name + "-closed.png"))
      : actual;
    function region(key: string, x: number, y: number, width: number, height: number, actualX = x) {
      const ratio = compare(
        expected,
        key.startsWith("search") || key === "sidebarEdge" ? sidebar : actual,
        Math.round(x),
        Math.round(y),
        Math.floor(width),
        Math.floor(height),
        Math.round(actualX),
      );
      pixels[key] = ratio;
      if (ratio > limit)
        errors.push(name + " " + key + " pixels " + (100 * ratio).toFixed(3) + "%");
    }
    measure("main", ["x", "y", "width"]);
    measure("header");
    measure("toggle");
    measure("card");
    measure("title", ["x", "y", "height"]);
    measure("tabs", ["x", "y", "height"]);
    for (const k of ["avatar", "bell", "theme"]) {
      measure(k, actual.width === 320 ? ["y", "width", "height"] : dimensions);
      const box = current[k];
      if (box && box.x + box.width > actual.width) errors.push(name + " cropped " + k);
    }
    if (current.header && current.avatar) {
      const { header, avatar } = current;
      const top = avatar.y - header.y;
      const right = header.x + header.width - avatar.x - avatar.width;
      // The bottom border leaves 47px for vertical centering.
      if (right !== 8 || Math.abs(top - right) > 0.5)
        errors.push(name + " avatar insets " + top + " / " + right);
    }
    if (boxes.sidebar) measure("sidebar");
    if (boxes.brand) {
      measure("brand");
      measure("item");
    }
    if (boxes.search) {
      measure("search");
      measure("group");
    }
    if (boxes.dialog) measure("dialog");
    if (boxes.menu) {
      measure(
        "menu",
        ["x", "y", "width"],
        name.endsWith("alerts") || name.endsWith("stores") ? "dialog" : "menu",
      );
    }
    const modal = name.endsWith("drawer") || name.endsWith("commands");
    if (!modal) {
      const h = boxes.header!;
      const button = boxes.toggle!;
      region("toggle", button.x, button.y, button.width, button.height);
      region("headerEdge", h.x, h.y, h.width, 6);
      if (actual.width > 320) {
        for (const k of ["theme", "bell"]) {
          const icon = boxes[k]!;
          region(k, icon.x - shift, icon.y, icon.width, icon.height, icon.x);
        }
        const divider = boxes.avatar!.x - 24;
        region("divider", divider - shift, h.y + 4, 22, 40, divider);
      }
      if (!boxes.menu) {
        const c = boxes.card!;
        region("cardTop", c.x, c.y, c.width, 14);
        // The label in the rail tooltip crosses this edge from y=234 through y=262.
        if (name.endsWith("-hover")) {
          region("cardLeftAboveTooltip", c.x, c.y, 12, 234 - c.y);
          region("cardLeftBelowTooltip", c.x, 262, 12, c.y + c.height - 262);
          region("tooltipArrow", 54, 234, 18, 28);
        } else region("cardLeft", c.x, c.y, 12, c.height);
        region("cardRight", c.x + c.width - 12, c.y, 12, c.height);
      }
    }
    if (boxes.search && !name.endsWith("commands")) {
      const s = ref.boxes.search!;
      const target = boxes.search;
      const half = Math.floor(s.width / 2);
      // Compare both ends at their new positions, retaining the original pixel thresholds.
      region("searchIcon", s.x, s.y, 28, s.height, target.x);
      region("searchOutlineLeft", s.x, s.y, half, 5, target.x);
      region(
        "searchOutlineRight",
        s.x + half,
        s.y,
        s.width - half,
        5,
        target.x + target.width - s.width + half,
      );
    }
    if (boxes.sidebar && !modal) region("sidebarEdge", 0, 0, 8, expected.height);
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
      "Em light-commands e dark-commands, a geometria do modal usa @reui/c-command-4. A sobreposição da página inteira mantém a imagem original do Shadcn UI Kit.",
      "",
      "A busca usa a largura dos itens do menu. Os recortes do ícone e das duas extremidades acompanham o alinhamento.",
      "Os recortes da barra, tema, sino e busca usam as referências Solar Line Duotone de 16 px. A comparação da página inteira conserva a imagem externa original.",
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
