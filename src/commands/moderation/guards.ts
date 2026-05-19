import { GuildMember, MessageFlags, type ChatInputCommandInteraction, type User } from "discord.js";
import { getTranslator } from "../../i18n/index.ts";

export async function resolveMember(
  interaction: ChatInputCommandInteraction,
  optionName: string,
  targetUser: User,
): Promise<GuildMember | null> {
  const guild = interaction.guild;
  if (!guild) {
    return null;
  }

  const raw = interaction.options.getMember(optionName);
  if (raw instanceof GuildMember) {
    return raw;
  }

  try {
    return await guild.members.fetch(targetUser.id);
  } catch {
    return null;
  }
}

type ModerationGuardOptions = {
  allowSelf?: boolean;
  memberOptional?: boolean;
  checkKickable?: boolean;
  checkBannable?: boolean;
  checkModeratable?: boolean;
  checkManageable?: boolean;
};

export async function ensureModerationTarget(
  interaction: ChatInputCommandInteraction,
  targetUser: User,
  targetMember: GuildMember | null,
  opts: ModerationGuardOptions = {},
): Promise<boolean> {
  const t = getTranslator(interaction.locale);

  if (!opts.allowSelf && targetUser.id === interaction.user.id) {
    await interaction.reply({
      content: t("errorCannotModerateSelf"),
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }

  if (!opts.allowSelf && targetUser.id === interaction.client.user.id) {
    await interaction.reply({
      content: t("errorCannotModerateBot"),
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }

  const guild = interaction.guild;
  if (!guild) {
    return false;
  }

  if (targetUser.id === guild.ownerId) {
    await interaction.reply({
      content: t("errorCannotModerateOwner"),
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }

  if (!opts.memberOptional && !targetMember) {
    await interaction.reply({
      content: t("errorMemberNotInGuild"),
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }

  if (opts.checkKickable && targetMember && !targetMember.kickable) {
    await interaction.reply({
      content: t("errorTargetNotKickable"),
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }

  if (opts.checkModeratable && targetMember && !targetMember.moderatable) {
    await interaction.reply({
      content: t("errorTargetNotModeratable"),
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }

  if (opts.checkBannable && targetMember && !targetMember.bannable) {
    await interaction.reply({
      content: t("errorTargetNotBannable"),
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }

  if (opts.checkManageable && targetMember && !targetMember.manageable) {
    await interaction.reply({
      content: t("errorTargetNotNicknamable"),
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }

  return true;
}
