import { PermissionFlagsBits as P } from "discord.js";
import { i18n, type Language } from "../i18n/index.ts";
import { defaults, usesContent, type Protection, type Filter } from "./filters.ts";

export const steps = ["log", "notice", "warn", 5, 10, 30, 60, 360, 1440, "kick", "ban"] as const;
export type Step = (typeof steps)[number];
export type Progression = { mode: "off" | "simulate" | "active"; days: number; steps: Step[] };
export const profiles = ["light", "medium", "strict"] as const;
type Profile = (typeof profiles)[number];
export function policy(): Progression {
  return { mode: "off", days: 30, steps: ["notice", "warn", 10, 60, 360, 1440] };
}
export function preset(level: Profile, base: Protection, content: boolean) {
  const filters: Filter[] = ["flood", "mentions", "repeat"];
  if (level !== "light") filters.push("invite", "emoji", "caps");
  if (level === "strict") filters.push("links");
  for (const key of ["words", "domains"] as const)
    if (base.filters.includes(key) && base[key].length) filters.push(key);
  const limits = {
    light: { flood: 9, repeat: 5, mentions: 8, caps: 90, emoji: 15 },
    medium: defaults().limits,
    strict: { flood: 4, repeat: 2, mentions: 3, caps: 65, emoji: 6 },
  };
  const protection: Protection = {
    ...base,
    mode: "simulate",
    filters: filters.filter((f) => content || !usesContent(f)),
    limits: limits[level],
  };
  const progression = policy();
  progression.mode = "simulate";
  if (level === "light") {
    progression.steps = ["notice", "notice", "warn", "warn", 5, 10];
    progression.days = 7;
  }
  if (level === "strict") progression.steps = ["notice", "warn", 10, 60, "kick", "ban"];
  return { protection, progression };
}
export function stepName(step: Step, lng: Language) {
  switch (step) {
    case "log":
      return i18n.t("strikeLog", { lng });
    case "notice":
      return i18n.t("strikeNotice", { lng });
    case "warn":
      return i18n.t("auditEventWarn", { lng });
    case "kick":
      return i18n.t("memberKicked", { lng });
    case "ban":
      return i18n.t("memberBanned", { lng });
    default:
      return i18n.t("auditEventTimeout", { lng }) + " · " + step.toLocaleString(lng) + " min";
  }
}
export function required(choices: Step[]) {
  let result = P.ManageMessages;
  for (const step of choices) {
    if (step === "ban") result |= P.BanMembers;
    if (step === "kick") result |= P.KickMembers;
    if (step === "warn" || typeof step === "number") result |= P.ModerateMembers;
  }
  return result;
}
