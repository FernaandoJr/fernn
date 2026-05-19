import {
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  time,
  TimestampStyles,
} from "discord.js";

import { colors } from "../../../constants/colors.ts";
import { getTranslator } from "../../../i18n/index.ts";
import type { SlashCommand } from "../../../types/command.ts";
import { createDefaultEmbed } from "../../../utils/defaultEmbed.ts";
import { ensureModerationTarget, resolveMember } from "../guards.ts";
import { replyIfNotInGuild } from "../../../utils/interactionGuards.ts";

const MAX_TIMEOUT_SECONDS = 2_419_200;

export const muteCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("mute")
    .setDescription("Timeout a member (Discord mute).")
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((option) => option.setName("member").setDescription("The member to timeout").setRequired(true))
    .addIntegerOption((option) =>
      option
        .setName("duration")
        .setDescription("Duration in seconds (max 28 days)")
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(MAX_TIMEOUT_SECONDS),
    )
    .addStringOption((option) => option.setName("reason").setDescription("Reason for the timeout").setRequired(false)),
  async execute(interaction) {
    const t = getTranslator(interaction.locale);

    if (!(await replyIfNotInGuild(interaction))) {
      return;
    }

    const targetUser = interaction.options.getUser("member", true);
    const durationSeconds = interaction.options.getInteger("duration", true);
    const reason = interaction.options.getString("reason") ?? t("muteNoReason");
    const targetMember = await resolveMember(interaction, "member", targetUser);

    if (
      !(await ensureModerationTarget(interaction, targetUser, targetMember, {
        checkModeratable: true,
      }))
    ) {
      return;
    }

    if (!targetMember) {
      await interaction.reply({ content: t("errorMemberNotInGuild"), flags: MessageFlags.Ephemeral });
      return;
    }

    const durationMs = durationSeconds * 1000;
    await targetMember.timeout(durationMs, reason);

    const expiresAtUnix = Math.floor((Date.now() + durationMs) / 1000);

    const embed = createDefaultEmbed({
      color: colors.success,
      title: t("muteTitle"),
      description: t("muteDescription", { target: targetUser.username }),
    }).addFields(
      {
        name: t("muteFieldDuration"),
        value: `${time(expiresAtUnix, TimestampStyles.RelativeTime)} (${time(expiresAtUnix, TimestampStyles.LongDateTime)})`,
      },
      { name: t("muteFieldReason"), value: reason },
      {
        name: t("muteFieldModerator"),
        value: interaction.user.username,
      },
    );

    await interaction.reply({ embeds: [embed] });
  },
};
