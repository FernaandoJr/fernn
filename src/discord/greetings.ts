import type { Guild } from "discord.js";
import { i18n, serverLanguage } from "../i18n/index.ts";
import type { Greeting } from "../database/automation.ts";
import { safe } from "../commands/details.ts";

export function validBanner(value: string) {
  if (!value || /^attachment:\/\/banner\.(?:png|jpg|gif|webp)$/.test(value)) return true;
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.port &&
    url.hostname.includes(".") &&
    !/^(?:[\d.]+|localhost)$/.test(url.hostname) &&
    /\.(?:png|jpe?g|gif|webp)$/i.test(url.pathname)
  );
}

export function greeting(guild: Guild, userId: string, spec: Greeting) {
  const values = {
    user: `<@${userId}>`,
    server: safe(guild.name),
    memberCount: guild.memberCount.toLocaleString(serverLanguage(guild.id)),
  };
  const body = spec.text.replace(
    /\{(user|server|memberCount)\}/g,
    (_, key: keyof typeof values) => values[key],
  );
  if (
    !body.trim() ||
    body.length >= 1900 ||
    /[{}]/.test(spec.text.replace(/\{(user|server|memberCount)\}/g, "")) ||
    !validBanner(spec.image)
  )
    return;
  return { tone: "info" as const, body, ...(spec.image ? { image: spec.image } : {}) };
}

export function defaultGreeting(guildId: string, kind: "welcome" | "farewell"): Greeting {
  const params = {
    lng: serverLanguage(guildId),
    user: "{user}",
    server: "{server}",
    total: "{memberCount}",
  };
  return {
    channel: "",
    text: kind === "welcome" ? i18n.t("defaultWelcome", params) : i18n.t("defaultFarewell", params),
    image: "",
  };
}
