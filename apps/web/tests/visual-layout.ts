import type { PNG } from "pngjs";
type Rect = readonly [x: number, y: number, width: number, height: number];
type Target = {
  box: Rect;
  font: number | undefined;
  weight: number | undefined;
  radius: number | undefined;
};
const target = (box: Rect, font?: number, weight?: number, radius?: number) => ({
  box,
  font,
  weight,
  radius,
});

// Geometry in CSS pixels, independent of the DOM under test.
export function layout(name: string, { width: w, height: h }: Pick<PNG, "width" | "height">) {
  const mobile = w < 768,
    drawer = name.endsWith("-drawer");
  const rail = !mobile && (w < 992 || /-(rail|hover|popup)$/.test(name));
  const left = mobile ? 0 : rail ? 72 : 256;
  const x = mobile ? 16 : left + 25;
  const columns = w - left - 10 >= 768 ? 4 : 2;
  const gutter = w < 640 ? 12 : 16;
  const cardWidth = (w - x - (mobile ? 16 : 33) - (columns - 1) * gutter) / columns;
  const targets: Record<string, Target> = {
    main: target([left, mobile ? 0 : 8, w - left - (mobile ? 0 : 8), 0]),
    header: target(mobile ? [0, 0, w, 48] : [left + 1, 9, w - left - 10, 48]),
    toggle: target(mobile ? [4, 0, 48, 48] : [left + 17, 16.5, 32, 32]),
    avatar: target(mobile ? [w - 44, 8, 32, 32] : [w - 57, 16.5, 32, 32]),
    bell: target(mobile ? [w - 100, 0, 48, 48] : [w - 202, 16.5, 32, 32]),
    title: target([x, mobile ? 74 : 81, 0, mobile ? 28 : 32], mobile ? 20 : 24, 600, 0),
    card: target(
      [x, mobile ? (w <= 390 ? 264 : 256) : rail ? 265 : 201, cardWidth, mobile ? 82 : 102],
      14,
      400,
      12,
    ),
  };
  if (!mobile) {
    targets.theme = target([w - 162, 16.5, 32, 32]);
    targets.sidebar = target([0, 0, rail ? 64 : 256, h]);
  }
  if (mobile || rail) targets.tabs = target(mobile ? [16, 124, w - 32, 56] : [x, 137, 282, 40]);
  if (drawer) {
    const panel = w * 0.75;
    targets.dialog = target([0, 0, panel, h]);
    targets.brand = target([0, 0, panel - 1, 64], 14, 400, 0);
    targets.search = target([8, 8, panel - 65, 48], 16, 400, 8);
    targets.group = target([8, 72, panel - 17, 32], 12, 500, 8);
    targets.item = target([8, 104, panel - 17, 48], 14, 400, 8);
  } else if (!mobile) {
    targets.brand = target(rail ? [12, 8, 48, 88] : [8, 8, 240, 96], 16, 400, 0);
    targets.search = target(rail ? [20, 56, 32, 32] : [16, 64, 224, 32], 14, 400, 8);
    targets.group = target(rail ? [20, 72, 32, 32] : [16, 112, 224, 32], 12, 500, 8);
    targets.item = target(rail ? [20, 104, 32, 32] : [16, 144, 224, 32], 14, rail ? 500 : 400, 8);
  }
  if (name.endsWith("-commands"))
    targets.dialog = target([(w - 512) / 2, (h - 350) / 2, 512, 350], 16, 400, 16);
  if (name.endsWith("-stores")) targets.dialog = target([16, 60, 256, 0], 16, 400, 16);
  if (name.endsWith("-alerts")) targets.dialog = target([w - 490, 53, 320, 0], 16, 400, 16);
  if (name.endsWith("-profile")) targets.menu = target([w - 281, 53, 256, 0], 16, 400, 16);
  if (name.endsWith("-popup")) targets.menu = target([56, 232, 144, 0], 16, 400, 16);
  const regions: Record<string, Rect> = {};
  if (!drawer && !name.endsWith("-commands")) {
    regions.headerEdge = [left + (mobile ? 0 : 1), mobile ? 0 : 9, 56, 6];
    regions.toggle = targets.toggle!.box;
    regions.bell = targets.bell!.box;
    if (!mobile) {
      regions.theme = targets.theme!.box;
      regions.divider = [w - 81, 13, 22, 40];
      regions.sidebarEdge = [0, 0, 8, h];
    }
    if (!targets.menu && !targets.dialog) {
      const [cx, cy, cw, ch] = targets.card!.box;
      regions.cardTop = [cx, cy, cw, 10];
      regions.cardLeft = [cx, cy, 10, ch];
      regions.cardRight = [cx + cw - 10, cy, 10, ch];
      if (name.endsWith("-hover")) regions.tooltipArrow = [54, 234, 18, 28];
    }
  }
  if (targets.search && !name.endsWith("-commands")) {
    const [sx, sy, sw, sh] = targets.search.box;
    regions.searchIcon = [sx, sy, 28, sh];
    regions.searchOutline = [sx, sy, sw, 5];
  }
  if (name.endsWith("-commands")) regions.dialogCorner = [(w - 512) / 2, (h - 350) / 2, 20, 12];
  return { targets, regions };
}
