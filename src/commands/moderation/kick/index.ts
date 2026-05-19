import { InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

import { colors } from "../../../constants/colors.ts";
import { getTranslator } from "../../../i18n/index.ts";
import type { SlashCommand } from "../../../types/command.ts";
import { createDefaultEmbed } from "../../../utils/defaultEmbed.ts";
import { ensureModerationTarget, resolveMember } from "../guards.ts";
import { replyIfNotInGuild } from "../../../utils/interactionGuards.ts";

export const kickCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Kick a member from this server.")
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption((option) => option.setName("member").setDescription("The member to kick").setRequired(true))
    .addStringOption((option) => option.setName("reason").setDescription("Reason for the kick").setRequired(true)),
  async execute(interaction) {
    const t = getTranslator(interaction.locale);

    if (!(await replyIfNotInGuild(interaction))) {
      return;
    }

    const targetUser = interaction.options.getUser("member", true);
    const reason = interaction.options.getString("reason", true);
    const targetMember = await resolveMember(interaction, "member", targetUser);

    if (
      !(await ensureModerationTarget(interaction, targetUser, targetMember, {
        checkKickable: true,
      }))
    ) {
      return;
    }

    if (!targetMember) {
      await interaction.reply({ content: t("errorMemberNotInGuild"), flags: MessageFlags.Ephemeral });
      return;
    }
    await targetMember.kick(reason);

    const embed = createDefaultEmbed({
      color: colors.success,
      title: t("kickTitle"),
      description: t("kickDescription", { target: targetUser.username }),
    }).addFields(
      { name: t("kickFieldReason"), value: reason },
      {
        name: t("kickFieldModerator"),
        value: interaction.user.username,
      },
    );

    await interaction.reply({ embeds: [embed] });
  },
};
