import { Locale } from "discord.js";

import esCommon from "./locales/es/common.json";
import ptBrCommon from "./locales/pt-BR/common.json";

type CommonKey = keyof typeof esCommon;

export function nameLocalizations(key: CommonKey): Partial<Record<Locale, string>> {
  const esVal = esCommon[key];
  const ptVal = ptBrCommon[key];
  if (typeof esVal !== "string" || typeof ptVal !== "string") {
    return {};
  }
  return {
    [Locale.SpanishES]: esVal,
    [Locale.PortugueseBR]: ptVal,
  };
}
