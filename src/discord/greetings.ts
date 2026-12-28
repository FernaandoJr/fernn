import type { Guild } from "discord.js";
import { i18n, languages, serverLanguage } from "../i18n/index.ts";
import type { Greeting, GreetingKind } from "../database/automation.ts";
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
  const lng = serverLanguage(guild.id);
  const values = {
    user: `<@${userId}>`,
    server: safe(guild.name),
    memberCount: guild.memberCount.toLocaleString(lng),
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
  const total = values.memberCount;
  const members =
    guild.memberCount === 1
      ? i18n.t("oneMember", { lng, total })
      : i18n.t("memberTotal", { lng, total });
  const details = [
    !spec.text.includes("{server}") && values.server,
    !spec.text.includes("{memberCount}") && members,
  ]
    .filter(Boolean)
    .join(" · ");
  return { body, details, image: spec.image };
}

// Reconhecer apenas os modelos antigos exatos, sem regravar mensagens personalizadas.
const templates = { welcome: new Set<string>(), farewell: new Set<string>() };
const user = "{user}";
for (const lng of languages) {
  const params = { lng, user, server: "{server}", total: "{memberCount}" };
  templates.welcome
    .add(i18n.t("legacyWelcome", params))
    .add(i18n.t("defaultWelcome", { lng, user }));
  templates.farewell
    .add(i18n.t("legacyFarewell", params))
    .add(i18n.t("defaultFarewell", { lng, user }));
}

export function greetingSettings(guildId: string, kind: GreetingKind, saved?: Greeting): Greeting {
  if (saved && !templates[kind].has(saved.text)) return saved;
  const lng = serverLanguage(guildId);
  return {
    channel: saved?.channel ?? "",
    text:
      kind === "welcome"
        ? i18n.t("defaultWelcome", { lng, user })
        : i18n.t("defaultFarewell", { lng, user }),
    image: saved?.image ?? "",
  };
}
