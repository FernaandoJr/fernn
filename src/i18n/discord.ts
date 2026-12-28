import {
  ApplicationCommandType,
  Locale,
  SlashCommandBuilder,
  type SlashCommandStringOption,
  type SlashCommandIntegerOption,
  type SlashCommandBooleanOption,
  type SlashCommandUserOption,
  type SlashCommandRoleOption,
  type SlashCommandChannelOption,
} from "discord.js";
import { i18n, defaultLanguage, resolveLanguage, type Language } from "./index.ts";

// O Discord omite traduções iguais ao valor padrão ao devolver os comandos.
export function localizedCommand(labels: (lng: Language) => { name: string; description: string }) {
  return localize(new SlashCommandBuilder(), labels);
}

export function localize<
  T extends
    | SlashCommandBuilder
    | SlashCommandUserOption
    | SlashCommandStringOption
    | SlashCommandIntegerOption
    | SlashCommandBooleanOption
    | SlashCommandRoleOption
    | SlashCommandChannelOption,
>(builder: T, labels: (lng: Language) => { name: string; description: string }) {
  const base = labels(defaultLanguage);
  builder.setName(base.name).setDescription(base.description);
  for (const locale of Object.values(Locale)) {
    const entry = labels(resolveLanguage(locale));
    if (entry.name !== base.name) builder.setNameLocalization(locale, entry.name);
    if (entry.description !== base.description)
      builder.setDescriptionLocalization(locale, entry.description);
  }
  return builder;
}

export function checkLocalizedNames(
  commands: readonly (Pick<
    ReturnType<SlashCommandBuilder["toJSON"]>,
    "name" | "name_localizations"
  > & { type?: number | undefined })[],
) {
  for (const locale of Object.values(Locale)) {
    const names = new Set<string>();
    for (const command of commands) {
      const name = command.name_localizations?.[locale] ?? command.name;
      const key = (command.type ?? ApplicationCommandType.ChatInput) + ":" + name;
      if (names.has(key)) throw new Error(i18n.t("duplicateLocalizedCommand", { locale, name }));
      names.add(key);
    }
  }
}
