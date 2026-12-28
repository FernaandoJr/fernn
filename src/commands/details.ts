import {
  SnowflakeUtil,
  ChannelType,
  PermissionFlagsBits,
  escapeMarkdown,
  version,
  type ChatInputCommandInteraction,
} from "discord.js";
import { i18n, interactionLanguage, type Language } from "../i18n/index.ts";
import type { Card } from "../ui/components.ts";

export function safe(name: string) {
  return escapeMarkdown(name.replaceAll(/\s+/g, " "))
    .replaceAll("@", "@\u200b")
    .replaceAll("<", "‹");
}
export function date(ms: number) {
  return `<t:${Math.floor(ms / 1000)}:f>`;
}
export function line(label: string, value: string) {
  return `**${label}**  ${value}`;
}
function info(title: string, ...lines: string[]): Card {
  return { tone: "info", title, body: lines.join("\n") };
}
export function server(input: ChatInputCommandInteraction): Card {
  const lng = interactionLanguage(input);
  const guild = input.guild;
  if (!guild) return { tone: "warning", body: i18n.t("guildOnly", { lng }) };
  const number = new Intl.NumberFormat(lng);
  return info(
    i18n.t("serverDetails", { lng }),
    safe(guild.name),
    line(i18n.t("identifier", { lng }), guild.id),
    line(i18n.t("serverOwner", { lng }), `<@${guild.ownerId}>`),
    line(i18n.t("createdOn", { lng }), date(guild.createdTimestamp)),
    line(i18n.t("members", { lng }), number.format(guild.memberCount)),
    line(i18n.t("roles", { lng }), number.format(guild.roles.cache.size - 1)),
    line(i18n.t("boosts", { lng }), number.format(guild.premiumSubscriptionCount ?? 0)),
  );
}
export function role(input: ChatInputCommandInteraction): Card {
  const lng = interactionLanguage(input);
  const chosen = input.options.getRole("role", true);
  const role = input.guild?.roles.cache.get(chosen.id);
  if (!role) return { tone: "warning", body: i18n.t("roleUnavailable", { lng }) };
  return info(
    i18n.t("roleDetails", { lng }),
    safe(role.name),
    line(i18n.t("identifier", { lng }), role.id),
    line(i18n.t("roleColor", { lng }), role.hexColor),
    line(i18n.t("rolePosition", { lng }), role.position.toLocaleString(lng)),
    line(i18n.t("createdOn", { lng }), date(role.createdTimestamp)),
  );
}

function channelName(type: ChannelType, lng: Language) {
  switch (type) {
    case ChannelType.GuildText:
      return i18n.t("textChannel", { lng });
    case ChannelType.GuildVoice:
      return i18n.t("voiceChannel", { lng });
    case ChannelType.GuildForum:
      return i18n.t("forumChannel", { lng });
    case ChannelType.GuildCategory:
      return i18n.t("channelCategory", { lng });
    case ChannelType.GuildAnnouncement:
      return i18n.t("announcementChannel", { lng });
    case ChannelType.GuildStageVoice:
      return i18n.t("stageChannel", { lng });
    case ChannelType.GuildMedia:
      return i18n.t("mediaChannel", { lng });
    default:
      return i18n.t("threadChannel", { lng });
  }
}
export function channel(input: ChatInputCommandInteraction): Card {
  const lng = interactionLanguage(input);
  const id = input.options.getChannel("channel")?.id ?? input.channelId;
  const target = input.guild?.channels.cache.get(id);
  const bot = input.guild?.members.me;
  const member = input.member;
  if (
    !target ||
    !bot ||
    !member ||
    !("guild" in member) ||
    ![member, bot].every((viewer) => {
      const permissions = target.permissionsFor(viewer);
      return (
        permissions?.has(PermissionFlagsBits.ViewChannel) &&
        (target.type !== ChannelType.PrivateThread ||
          permissions.has(PermissionFlagsBits.ManageThreads) ||
          target.members.cache.has(viewer.id))
      );
    })
  )
    return { tone: "warning", body: i18n.t("channelUnavailable", { lng }) };
  return info(
    i18n.t("channelDetails", { lng }),
    safe(target.name),
    line(i18n.t("identifier", { lng }), target.id),
    line(i18n.t("channelKind", { lng }), channelName(target.type, lng)),
    line(
      i18n.t("createdOn", { lng }),
      date(target.createdTimestamp ?? SnowflakeUtil.timestampFrom(target.id)),
    ),
  );
}
export function bot(input: ChatInputCommandInteraction): Card {
  const lng = interactionLanguage(input);
  const { client } = input;
  const ping = client.ws.ping;
  return info(
    i18n.t("botCategory", { lng }),
    line(i18n.t("servers", { lng }), client.guilds.cache.size.toLocaleString(lng)),
    line(
      i18n.t("latency", { lng }),
      ping >= 0
        ? i18n.t("latencyInMilliseconds", { lng, ms: Math.round(ping) })
        : i18n.t("waitingForLatency", { lng }),
    ),
    line(i18n.t("versions", { lng }), `Node.js ${process.version}  ·  discord.js ${version}`),
  );
}
export function uptime(input: ChatInputCommandInteraction): Card {
  const lng = interactionLanguage(input);
  const seconds = Math.floor(input.client.uptime / 1000);
  const duration = new Intl.NumberFormat(lng, { minimumIntegerDigits: 2, useGrouping: false });
  const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => duration.format(value))
    .join(":");
  return info(
    i18n.t("sessionDuration", { lng }),
    `**${clock}**`,
    line(i18n.t("onlineSince", { lng }), date(input.client.readyTimestamp)),
  );
}
