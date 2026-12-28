import { PermissionFlagsBits, type ChatInputCommandInteraction } from "discord.js";
import type { Services } from "../database/session.ts";
import {
  currentPreferences,
  defaultLanguage,
  i18n,
  interactionLanguage,
  languages,
  rememberLanguage,
  type Language,
} from "../i18n/index.ts";
import type { Panel } from "../ui/panels.ts";

function languageName(language: Language) {
  return new Intl.DisplayNames([language], { type: "language" }).of(language)!;
}

export function languagePanel(
  origin: ChatInputCommandInteraction,
  scope: "users" | "guilds",
  services: Services,
): Panel {
  const guild = scope === "guilds";
  const id = guild ? origin.guildId! : origin.user.id;
  const lng = interactionLanguage(origin);
  const choices = [null, ...languages];
  const current = currentPreferences()[scope].get(id) ?? null;
  const title = guild ? i18n.t("serverLanguage", { lng }) : i18n.t("personalLanguage", { lng });
  const hint = guild ? i18n.t("guildHint", { lng }) : i18n.t("personalHint", { lng });
  return {
    initial: choices.indexOf(current),
    picker: i18n.t("chooseLanguage", { lng }),
    pages: choices.map((language) => {
      const label = language
        ? languageName(language)
        : guild
          ? i18n.t("resetDefault", { lng })
          : i18n.t("followDiscord", { lng });
      return {
        tone: "info",
        title,
        label,
        body: i18n.t("selectedLanguage", { lng, language: label }) + "\n\n" + hint,
      };
    }),
    async save(index, input) {
      const language = choices[index] ?? null;
      if (guild && !input.memberPermissions?.has(PermissionFlagsBits.ManageGuild))
        return { tone: "warning", body: i18n.t("missingMemberPermissions", { lng }) };
      const store = services.store;
      if (!store || (guild && !(await store.setGuildLanguage(id, language))))
        return { tone: "error", body: i18n.t("saveUnavailable", { lng }) };
      if (!guild) await store.setUserLanguage(id, language);
      rememberLanguage(scope, id, language);
      const after = interactionLanguage(input);
      const body = guild
        ? i18n.t("guildSaved", { lng: after, language: languageName(language ?? defaultLanguage) })
        : language
          ? i18n.t("languageSaved", { lng: after, language: languageName(language) })
          : i18n.t("languageReset", { lng: after });
      return { tone: "success", body };
    },
  };
}
