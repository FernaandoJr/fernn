import { createTranslator } from "next-intl";
import pt from "../messages/pt-BR/common.json";
import en from "../messages/en-US/common.json";
import es from "../messages/es-ES/common.json";
import { notFound } from "next/navigation";
export const languages = { "pt-BR": "Português", "en-US": "English", "es-ES": "Español" };
export type Locale = keyof typeof languages;
export type Params = { params: Promise<{ locale: string }> };
export function language(value: string): Locale {
  if (value === "en-US" || value === "es-ES" || value === "pt-BR") return value;
  notFound();
}
export const messages = { "pt-BR": pt, "en-US": en, "es-ES": es };
export function translate(locale: Locale) {
  return createTranslator({ locale, messages: messages[locale] });
}
