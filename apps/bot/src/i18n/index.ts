import type { locales } from "@fernn/contract";
import { Locale } from "discord.js";
import { createInstance } from "i18next";
import en from "./locales/en-US/common.json" with { type: "json" };
import es from "./locales/es-ES/common.json" with { type: "json" };
import pt from "./locales/pt-BR/common.json" with { type: "json" };

export const catalogs = {
  [Locale.EnglishUS]: { common: en },
  [Locale.PortugueseBR]: { common: pt },
  [Locale.SpanishES]: { common: es },
} satisfies Record<Language, { common: typeof en }>;

export type Language = (typeof locales)[number];
export const languages = Object.keys(catalogs) as Language[];
export const defaultLanguage = Locale.EnglishUS;

export type Preferences = {
  users: ReadonlyMap<string, Language>;
  guilds: ReadonlyMap<string, Language | null>;
};
let preferences: Preferences = { users: new Map(), guilds: new Map() };
export function loadPreferences(snapshot: Preferences) {
  preferences = snapshot;
}
export function currentPreferences() {
  return preferences;
}
export function rememberLanguage(scope: "users" | "guilds", id: string, language: Language | null) {
  function changed<T extends Language | null>(old: ReadonlyMap<string, T | Language>) {
    const entries = new Map(old);
    if (language) entries.set(id, language);
    else entries.delete(id);
    return entries;
  }
  preferences =
    scope === "users"
      ? { ...preferences, users: changed(preferences.users) }
      : { ...preferences, guilds: changed(preferences.guilds) };
}
export function serverLanguage(guildId: string) {
  return preferences.guilds.get(guildId) ?? defaultLanguage;
}
export function interactionLanguage(input: {
  locale: string;
  user?: { id: string };
  guildId?: string | null;
}): Language {
  const selected = input.user && preferences.users.get(input.user.id);
  return (
    selected ??
    resolveLanguage(input.locale, input.guildId ? serverLanguage(input.guildId) : defaultLanguage)
  );
}

export function resolveLanguage(
  locale?: string | null,
  fallback: Language = defaultLanguage,
): Language {
  const tag = locale?.toLowerCase();
  const language = tag?.split("-")[0];
  return (
    languages.find((id) => id.toLowerCase() === tag) ??
    languages.find((id) => id.split("-")[0] === language) ??
    fallback
  );
}

export const i18n = createInstance();
const development = process.env.NODE_ENV !== "production";
// Um idioma incompleto pode usar o inglês antes de disparar missingKeyHandler.
if (development) {
  for (const lng of languages) {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      if (!catalogs[lng].common[key]?.trim()) console.warn(`[i18n] ${lng} missing common.${key}`);
    }
  }
}

await i18n.init({
  resources: catalogs,
  ns: ["common"],
  defaultNS: "common",
  keySeparator: false,
  lng: resolveLanguage(Intl.DateTimeFormat().resolvedOptions().locale),
  fallbackLng: defaultLanguage,
  supportedLngs: languages,
  load: "currentOnly",
  returnEmptyString: false,
  interpolation: { escapeValue: false },
  saveMissing: development,
  saveMissingTo: "current",
  missingKeyHandler: ([lng], ns, key) => console.warn(`[i18n] ${lng} missing ${ns}.${key}`),
});
