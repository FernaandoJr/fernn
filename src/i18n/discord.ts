import { Locale, SlashCommandBuilder } from "discord.js";
import { catalogs, defaultLanguage, resolveLanguage, type CommandKey } from "./index.ts";

// O Discord omite traduções iguais ao valor padrão ao devolver os comandos.
export function localizedCommand(key: CommandKey) {
  const base = catalogs[defaultLanguage].commands[key];
  const builder = new SlashCommandBuilder().setName(base.name).setDescription(base.description);
  for (const locale of Object.values(Locale)) {
    const entry = catalogs[resolveLanguage(locale)].commands[key];
    if (entry.name !== base.name) builder.setNameLocalization(locale, entry.name);
    if (entry.description !== base.description)
      builder.setDescriptionLocalization(locale, entry.description);
  }
  return builder;
}

export function checkLocalizedNames(
  commands: readonly Pick<
    ReturnType<SlashCommandBuilder["toJSON"]>,
    "name" | "name_localizations"
  >[],
) {
  for (const locale of Object.values(Locale)) {
    const names = new Set<string>();
    for (const command of commands) {
      const name = command.name_localizations?.[locale] ?? command.name;
      if (names.has(name)) throw new Error(`Nome de comando duplicado em ${locale}: ${name}`);
      names.add(name);
    }
  }
}
