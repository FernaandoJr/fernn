import { MessageFlags, type ChatInputCommandInteraction } from "discord.js";

import { getTranslator } from "../i18n/index.ts";

/**
 * Replies with an ephemeral error and returns false if the interaction is not
 * inside a guild. Returns true if it is in a guild.
 */
export async function replyIfNotInGuild(interaction: ChatInputCommandInteraction): Promise<boolean> {
  const t = getTranslator(interaction.locale);

  if (!interaction.inGuild()) {
    await interaction.reply({
      content: t("errorGuildOnly"),
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }
  return true;
}
