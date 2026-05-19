import { AttachmentBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder, userMention } from "discord.js";

import { colors } from "../../../constants/colors.ts";
import { getTranslator } from "../../../i18n/index.ts";
import type { SlashCommand } from "../../../types/command.ts";
import { createDefaultEmbed } from "../../../utils/defaultEmbed.ts";
import { replyIfNotInGuild } from "../../../utils/interactionGuards.ts";
import { renderShipBanner } from "./utils/renderShipBanner.ts";
import {
  SHIP_TIER_MESSAGE_KEY,
  shipMessageIndex,
  shipPercentFromPairKey,
  shipTierForPercent,
  sortedPairKey,
} from "./utils/shipPair.ts";

export const shipCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("ship")
    .setDescription("Compatibility calculator — deterministic score for two users.")
    .setContexts(InteractionContextType.Guild)
    .addUserOption((option) => option.setName("user1").setDescription("First user").setRequired(true))
    .addUserOption((option) => option.setName("user2").setDescription("Second user").setRequired(true)),
  async execute(interaction) {
    const t = getTranslator(interaction.locale);

    if (!(await replyIfNotInGuild(interaction))) {
      return;
    }

    const user1 = interaction.options.getUser("user1", true);
    const user2 = interaction.options.getUser("user2", true);

    if (user1.id === user2.id) {
      await interaction.reply({
        content: t("errorShipSameUser"),
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const pairKey = sortedPairKey(user1.id, user2.id);
    const percent = shipPercentFromPairKey(pairKey);
    const tierKey = shipTierForPercent(percent);
    const messages = t(SHIP_TIER_MESSAGE_KEY[tierKey], {
      returnObjects: true,
    }) as string[];
    const idx = shipMessageIndex(pairKey, tierKey, messages.length);
    const verdict = messages[idx] ?? t("shipFallbackVerdict");

    const pairLabel = `${userMention(user1.id)} ${t("shipPairSeparator")} ${userMention(user2.id)}`;

    const embed = createDefaultEmbed({
      color: colors.primary,
      title: t("shipTitle"),
      description: t("shipDescription", { pair: pairLabel }),
    }).addFields(
      {
        name: t("shipFieldScore"),
        value: `${percent}%`,
        inline: true,
      },
      {
        name: t("shipFieldVerdict"),
        value: verdict,
        inline: false,
      },
    );

    let files: AttachmentBuilder[] | undefined;
    try {
      const png = await renderShipBanner(user1, user2, pairKey, percent);
      const attachment = new AttachmentBuilder(png, { name: "ship.png" });
      embed.setImage("attachment://ship.png");
      files = [attachment];
    } catch {
      // Banner is optional; embed still works without avatar composite.
    }

    await interaction.reply({
      embeds: [embed],
      ...(files ? { files } : {}),
    });
  },
};
