export const groups = [
  { title: "panel", items: ["overview", "ranking", "statistics"] },
  { title: "accountMenu", items: ["profile", "card", "language"] },
  { title: "community", items: ["welcome", "farewell", "levels", "roles", "reaction", "voice"] },
  { title: "safety", items: ["moderation", "protection", "raid", "logs", "events", "audit"] },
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
