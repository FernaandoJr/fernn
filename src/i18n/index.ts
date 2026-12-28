import { Locale } from "discord.js";
import en from "./locales/en-US.ts";
import es from "./locales/es-ES.ts";
import pt from "./locales/pt-BR.ts";

type MessageKey = keyof typeof en.messages;
export type CommandKey = keyof typeof en.commands;
type Catalog = {
  commands: Record<CommandKey, { name: string; description: string }>;
  messages: Record<MessageKey, string>;
};

export const catalogs = {
  [Locale.EnglishUS]: en,
  [Locale.PortugueseBR]: pt,
  [Locale.SpanishES]: es,
} satisfies Partial<Record<Locale, Catalog>>;

export type Language = keyof typeof catalogs;
export const languages = Object.keys(catalogs) as Language[];
export const defaultLanguage = Locale.EnglishUS;

// Primeiro a variante exata, depois a primeira tradução da mesma língua.
export function resolveLanguage(locale?: string | null): Language {
  const tag = locale?.toLowerCase();
  const language = tag?.split("-")[0];
  return (
    languages.find((id) => id.toLowerCase() === tag) ??
    languages.find((id) => id.split("-")[0] === language) ??
    defaultLanguage
  );
}

type Fields<S extends string> = S extends `${string}{${infer Key}}${infer Tail}`
  ? Key | Fields<Tail>
  : never;
type Args<K extends MessageKey> =
  Fields<(typeof en.messages)[K]> extends never
    ? []
    : [values: Record<Fields<(typeof en.messages)[K]>, string | number>];

export function translator(locale?: string | null) {
  const language = resolveLanguage(locale);
  const messages = catalogs[language].messages;
  function t<K extends MessageKey>(key: K, ...args: Args<K>) {
    const values: Record<string, string | number> | undefined = args[0];
    return messages[key].replace(/\{(\w+)\}/g, (_, field: string) => String(values?.[field]));
  }

  function plural(
    count: number,
    forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string },
  ) {
    const category = new Intl.PluralRules(language).select(count);
    return forms[category] ?? forms.other;
  }
  return { language, t, plural };
}
