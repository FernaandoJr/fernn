export const groups = [
  { label: "startHere", title: "panel", items: ["overview", "ranking", "statistics"] },
  { label: "startHere", title: "openAccount", items: ["profile", "card", "language"] },
  { label: "community", title: "reception", items: ["welcome", "farewell"] },
  { label: "community", title: "levels", items: ["levels"] },
  { label: "community", title: "roles", items: ["roles", "reaction"] },
  { label: "community", title: "voice", items: ["voice"] },
  { label: "manage", title: "safety", items: ["moderation", "protection", "raid"] },
  { label: "manage", title: "records", items: ["logs", "events", "audit"] },
] as const;
export type Section = (typeof groups)[number]["items"][number];
const names = new Set<string>(groups.flatMap((group) => group.items));
export function isSection(value: string): value is Section {
  return names.has(value);
}
const personal = new Set<Section>(["overview", "ranking", "profile", "card", "language"]);
export function canShow(section: Section, admin: boolean) {
  return admin || personal.has(section);
}
export function visibleGroups(admin: boolean) {
  return groups
    .map((g) => ({ ...g, items: g.items.filter((key) => canShow(key, admin)) as Section[] }))
    .filter((g) => g.items.length);
}
export function normalizeSearch(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}
