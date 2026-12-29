import { failure, log } from "../log.ts";
import { randomUUID } from "node:crypto";
import {
  ChannelType,
  ContainerBuilder,
  MessageFlags,
  PermissionFlagsBits as P,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type Guild,
  type TextChannel,
} from "discord.js";
import { i18n, serverLanguage, type Language } from "../i18n/index.ts";
import { eventDestinations, type EventGroup } from "../database/automation.ts";
import type { LogEntry } from "../database/audit.ts";
import type { Services } from "../database/session.ts";

export function auditLabels(lng: Language) {
  return {
    levels: i18n.t("levelTitle", { lng }),
    raid: i18n.t("raidTitle", { lng }),
    young: i18n.t("raidYoung", { lng }),
    automod: i18n.t("guardTitle", { lng }),
    ban: i18n.t("memberBanned", { lng }),
    unban: i18n.t("auditEventUnban", { lng }),
    kick: i18n.t("memberKicked", { lng }),
    timeout: i18n.t("auditEventTimeout", { lng }),
    untimeout: i18n.t("auditEventUntimeout", { lng }),
    nickname: i18n.t("nicknameChanged", { lng }),
    warn: i18n.t("auditEventWarn", { lng }),
    clearwarnings: i18n.t("auditEventClearwarnings", { lng }),
    clear: i18n.t("auditEventClear", { lng }),
    lock: i18n.t("auditEventLock", { lng }),
    unlock: i18n.t("auditEventUnlock", { lng }),
    slowmode: i18n.t("auditEventSlowmode", { lng }),
    join: i18n.t("memberArrived", { lng }),
    unknown: i18n.t("auditUnknown", { lng }),
    leave: i18n.t("memberLeft", { lng }),
    profile: i18n.t("memberUpdated", { lng }),
    boost: i18n.t("auditEventBoost", { lng }),
    unboost: i18n.t("auditEventUnboost", { lng }),
    voice: i18n.t("auditEventVoice", { lng }),
    voiceMute: i18n.t("auditEventVoiceMute", { lng }),
    deaf: i18n.t("auditEventDeaf", { lng }),
    roomCreate: i18n.t("auditEventRoomCreate", { lng }),
    roomDelete: i18n.t("auditEventRoomDelete", { lng }),
    roomTransfer: i18n.t("auditEventRoomTransfer", { lng }),
    roleCreate: i18n.t("roleCreated", { lng }),
    roleDelete: i18n.t("roleDeleted", { lng }),
    roleUpdate: i18n.t("roleUpdated", { lng }),
    channelCreate: i18n.t("channelCreated", { lng }),
    channelDelete: i18n.t("channelDeleted", { lng }),
    channelUpdate: i18n.t("channelUpdated", { lng }),
    permissions: i18n.t("auditEventPermissions", { lng }),
    guild: i18n.t("auditEventGuild", { lng }),
    emojiCreate: i18n.t("auditEventEmojiCreate", { lng }),
    emojiUpdate: i18n.t("auditEventEmojiUpdate", { lng }),
    emojiDelete: i18n.t("auditEventEmojiDelete", { lng }),
    stickerCreate: i18n.t("auditEventStickerCreate", { lng }),
    stickerUpdate: i18n.t("auditEventStickerUpdate", { lng }),
    stickerDelete: i18n.t("auditEventStickerDelete", { lng }),
    edit: i18n.t("messageEdited", { lng }),
    delete: i18n.t("messageDeleted", { lng }),
    roles: i18n.t("rolesChanged", { lng }),
    avatar: i18n.t("auditEventAvatar", { lng }),
    name: i18n.t("auditEventName", { lng }),
  };
}
export type AuditAction = keyof ReturnType<typeof auditLabels>;
type Category = EventGroup | "moderation";
type Detail = {
  id?: string;
  action: AuditAction;
  actor?: string | null | undefined;
  target?: string | null | undefined;
  time?: number;
  quiet?: boolean;
  source?: string;
  avatar?: string | undefined;
  body?: string;
};
const colors: Record<Category, number> = {
  messages: 0xe1aa54,
  membership: 0x58c99c,
  identity: 0x9788eb,
  structure: 0x6ea4ec,
  voice: 0x38b7bd,
  moderation: 0xf57972,
};
export function privateChannel(guild: Guild, id: string) {
  const dest = guild.channels.cache.get(id);
  const me = guild.members.me;
  if (
    dest?.type === ChannelType.GuildText &&
    me &&
    dest.permissionsFor(me)?.has(P.ViewChannel | P.SendMessages) &&
    dest.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel) === false
  )
    return dest;
}
function auditMessage(row: LogEntry, lng: Language, avatar?: string) {
  const labels = auditLabels(lng);
  const title = labels[row.action as AuditAction] ?? i18n.t("eventLogs", { lng });
  const heading = new TextDisplayBuilder().setContent("### " + title);
  const info = new TextDisplayBuilder().setContent(row.body);
  const box = new ContainerBuilder().setAccentColor(colors[row.group as Category]);
  if (avatar)
    box.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(heading, info)
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatar)),
    );
  else box.addTextDisplayComponents(heading, info);
  const footer = [
    "<t:" + Math.floor(row.createdAt.getTime() / 1000) + ":f>",
    row.targetId && "`" + row.targetId + "`",
    row.actorId && row.actorId !== row.targetId ? "`" + row.actorId + "`" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  box.addTextDisplayComponents(new TextDisplayBuilder().setContent("-# " + footer));
  return {
    flags: MessageFlags.IsComponentsV2 as const,
    components: [box.toJSON()],
    allowedMentions: { parse: [] },
  };
}

// Cada entrada detalhada substitui no máximo um evento simples no mesmo canal.
const recent = new WeakMap<Guild, Map<string, number[]>>();
function matches(guild: Guild, key: string, remember: boolean) {
  const index = recent.get(guild) ?? new Map<string, number[]>();
  const now = Date.now();
  const times = (index.get(key) ?? []).filter((t) => now - t < 10000);
  if (!remember) {
    const found = times.shift() !== undefined;
    if (times.length) index.set(key, times);
    else index.delete(key);
    return found;
  }
  if (index.size >= 2048) index.delete(index.keys().next().value!);
  index.set(key, [...times.slice(-15), now]);
  recent.set(guild, index);
  return false;
}

export async function record(
  services: Services,
  guild: Guild,
  group: Category,
  event: Detail,
  override?: TextChannel,
) {
  const dest = override ?? (await destination(services, guild, group));
  if (!dest || event.source === dest.id) return;
  const related = ["kick", "ban", "nickname", "clear"].includes(event.action) && event.target;
  const key = [dest.id, event.action, event.target].join(":");
  if (related && group !== "moderation") {
    if (
      (event.action === "nickname" || event.action === "clear") &&
      dest.id === (await services.moderation?.logChannel(guild.id))
    ) {
      await new Promise<void>((resolve) => setTimeout(resolve, 1800));
      if ((await destination(services, guild, group))?.id !== dest.id) return;
    }
    if (matches(guild, key, false)) return;
  }
  const lng = serverLanguage(guild.id);
  const row: LogEntry = {
    guildId: guild.id,
    id: event.id ?? randomUUID(),
    group,
    action: event.action,
    actorId: event.actor ?? null,
    targetId: event.target ?? null,
    createdAt: new Date(event.time ?? Date.now()),
    body: (event.body || "<@" + event.target + ">").slice(0, 1800),
  };
  if (services.audit && !(await services.audit.insert(row))) return;
  if (row.action === "raid") await services.reportNotice?.(guild.id, "raidAlert", row.id);
  if (event.quiet || !privateChannel(guild, dest.id)) return;
  if (related && group === "moderation") matches(guild, key, true);
  const avatar =
    event.avatar ??
    (event.actor
      ? guild.members.cache?.get(event.actor)?.displayAvatarURL({ size: 128 })
      : undefined);
  try {
    await dest.send(auditMessage(row, lng, avatar));
  } catch (error) {
    if (group !== "moderation") await services.reportNotice?.(guild.id, "deliveryFailure", row.id);
    throw error;
  }
}

export async function destination(services: Services, guild: Guild, group: Category) {
  const id =
    group === "moderation"
      ? await services.moderation?.logChannel(guild.id)
      : eventDestinations((await services.automation?.read(guild.id))?.automation.events)[group];
  return id ? privateChannel(guild, id) : undefined;
}

export function roomLog(
  services: Services,
  guild: Guild,
  action: "roomCreate" | "roomDelete" | "roomTransfer",
  channelId: string,
  owner: string,
  previous?: string,
) {
  const body =
    "<#" +
    channelId +
    "> · " +
    (previous ? "<@" + previous + "> → " : "") +
    "<@" +
    owner +
    "> · " +
    channelId;
  void record(services, guild, "voice", {
    action,
    body,
    target: owner,
    actor: previous ?? null,
    ...(action === "roomTransfer" ? {} : { id: action + ":" + channelId }),
  }).catch((error: unknown) => log("voice.audit_failed", failure(error)));
}
