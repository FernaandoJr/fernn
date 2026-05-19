import {
  EmbedBuilder,
  MessageFlags,
  type ColorResolvable,
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
} from "discord.js";

import { colors } from "../constants/colors.ts";

export const DEFAULT_EMBED_COLOR = colors.primary;

export type DefaultEmbedOptions = {
  title?: string;
  description?: string;
  color?: ColorResolvable;
};

export function createDefaultEmbed(options?: DefaultEmbedOptions): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(options?.color ?? DEFAULT_EMBED_COLOR).setTimestamp();

  if (options?.title !== undefined) {
    embed.setTitle(options.title);
  }
  if (options?.description !== undefined) {
    embed.setDescription(options.description);
  }

  return embed;
}

export function createLogEmbed(options?: DefaultEmbedOptions): EmbedBuilder {
  return createDefaultEmbed({
    ...options,
    color: options?.color ?? colors.info,
  });
}

export async function safeEphemeralReply(
  interaction: MessageComponentInteraction | ModalSubmitInteraction,
  content: string,
): Promise<void> {
  const payload = { content, flags: MessageFlags.Ephemeral } as const;
  if (interaction.deferred || interaction.replied) {
    await interaction.followUp(payload).catch(() => {});
  } else {
    await interaction.reply(payload).catch(() => {});
  }
}
