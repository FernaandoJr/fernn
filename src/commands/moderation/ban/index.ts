import { InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

import { colors } from "../../../constants/colors.ts";
import { getTranslator } from "../../../i18n/index.ts";
import type { SlashCommand } from "../../../types/command.ts";
import { createDefaultEmbed } from "../../../utils/defaultEmbed.ts";
import { ensureModerationTarget, resolveMember } from "../guards.ts";
import { replyIfNotInGuild } from "../../../utils/interactionGuards.ts";

export const banCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban a user from this server.")
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((option) => option.setName("member").setDescription("The user to ban").setRequired(true))
    .addStringOption((option) => option.setName("reason").setDescription("Reason for the ban").setRequired(true)),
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
        memberOptional: true,
        checkBannable: true,
      }))
    ) {
      return;
    }

    const guild = interaction.guild!;

    if (targetMember) {
      await targetMember.ban({ reason });
    } else {
      await guild.bans.create(targetUser, { reason });
    }

    const embed = createDefaultEmbed({
      color: colors.success,
      title: t("banTitle"),
      description: t("banDescription", { target: targetUser.username }),
    }).addFields(
      { name: t("banFieldReason"), value: reason },
      {
        name: t("banFieldModerator"),
        value: interaction.user.username,
      },
    );

    await interaction.reply({ embeds: [embed] });
  },
};
