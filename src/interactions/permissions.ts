import {
  MessageFlags,
  RESTJSONErrorCodes,
  PermissionFlagsBits as Permission,
  type GuildMember,
  type Interaction,
  type RepliableInteraction,
} from "discord.js";
import { i18n, interactionLanguage, type Language } from "../i18n/index.ts";

export type Access = {
  developerOnly?: boolean;
  guildOnly?: boolean;
  guildIds?: readonly string[];
  channelIds?: readonly string[];
  roleIds?: readonly string[];
  memberPermissions?: bigint;
  botPermissions?: bigint;
};

const moderationPermissions = {
  ban: Permission.BanMembers,
  kick: Permission.KickMembers,
  timeout: Permission.ModerateMembers,
  nickname: Permission.ManageNicknames,
};
export type ModerationAction = keyof typeof moderationPermissions;

function hasRole(member: Interaction["member"], allowed: readonly string[]) {
  if (!member) return false;
  const roles = member.roles;
  return Array.isArray(roles)
    ? roles.some((id) => allowed.includes(id))
    : allowed.some((id) => roles.cache.has(id));
}

// O autocomplete recebe as mesmas restrições de acesso, mesmo antes de haver um alvo.
export function accessDenied(
  input: Interaction,
  access: Access = {},
  moderation: ModerationAction | undefined,
  developers: ReadonlySet<string>,
) {
  const lng = interactionLanguage(input);
  if (access.developerOnly && !developers.has(input.user.id))
    return i18n.t("developerOnly", { lng });
  const required = moderation ? moderationPermissions[moderation] : 0n;
  const member = (access.memberPermissions ?? 0n) | required;
  const bot = (access.botPermissions ?? 0n) | required;
  if (
    !input.guildId &&
    (access.guildOnly || access.guildIds || access.channelIds || access.roleIds || member || bot)
  )
    return i18n.t("guildOnly", { lng });
  if (access.guildIds && (!input.guildId || !access.guildIds.includes(input.guildId)))
    return i18n.t("guildRestricted", { lng });
  if (access.channelIds && (!input.channelId || !access.channelIds.includes(input.channelId)))
    return i18n.t("channelRestricted", { lng });
  if (access.roleIds && !hasRole(input.member, access.roleIds))
    return i18n.t("roleRequired", { lng });
  if (member && !input.memberPermissions?.has(member))
    return i18n.t("missingMemberPermissions", { lng });
  if (bot && !input.appPermissions?.has(bot)) return i18n.t("missingBotPermissions", { lng });
  return undefined;
}

// O executor recebe o membro verificado e completa a resposta privada com editReply.
export async function moderationTarget(
  input: RepliableInteraction,
  action: ModerationAction | "warn" | "clearwarnings",
  id: string | null | undefined,
): Promise<GuildMember | string> {
  const lng = interactionLanguage(input);
  const guild = input.guild;
  if (!guild || !guild.ownerId || guild.id !== input.guildId || !id || !/^[1-9]\d{16,19}$/.test(id))
    return i18n.t("targetUnavailable", { lng });
  if (id === input.user.id) return i18n.t("cannotModerateSelf", { lng });
  if (id === input.client.user.id) return i18n.t("cannotModerateFernn", { lng });
  if (id === guild.ownerId) return i18n.t("cannotModerateOwner", { lng });
  const actor = input.member;
  if (!actor || !("guild" in actor) || actor.guild.id !== guild.id || actor.id !== input.user.id)
    return i18n.t("interactionDenied", { lng });

  if (!input.deferred) await input.deferReply({ flags: MessageFlags.Ephemeral });
  return checkedTarget(actor, action, id, input.client.user.id, lng, guild);
}
export async function checkedTarget(
  actor: GuildMember,
  action: ModerationAction | "warn" | "clearwarnings",
  id: string,
  botId: string,
  lng: Language,
  guild = actor.guild,
) {
  if (actor.guild.id !== guild.id) return i18n.t("interactionDenied", { lng });
  if (!guild.ownerId || [actor.id, botId, guild.ownerId].includes(id))
    return i18n.t("targetUnavailable", { lng });
  let target: GuildMember, bot: GuildMember;
  try {
    [target, bot] = await Promise.all([
      guild.members.fetch({ user: id, force: true }),
      guild.members.fetchMe({ force: true }),
    ]);
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === RESTJSONErrorCodes.UnknownMember
    )
      return i18n.t("targetUnavailable", { lng });
    throw error;
  }
  if (
    target.guild.id !== guild.id ||
    target.id !== id ||
    bot.guild.id !== guild.id ||
    bot.id !== botId
  )
    return i18n.t("targetUnavailable", { lng });
  const highest = target.roles.highest;
  if (actor.id !== guild.ownerId && actor.roles.highest.comparePositionTo(highest) <= 0)
    return i18n.t("memberHierarchy", { lng });
  if (bot.roles.highest.comparePositionTo(highest) <= 0) return i18n.t("botHierarchy", { lng });
  if (action === "timeout" && target.permissions.has(Permission.Administrator))
    return i18n.t("cannotTimeoutAdmin", { lng });
  return target;
}
