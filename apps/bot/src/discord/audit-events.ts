import {
  AuditLogEvent as A,
  Events,
  PermissionFlagsBits as P,
  PermissionsBitField,
  type Guild,
  type GuildAuditLogsEntry,
  type Message,
  type PartialMessage,
  type PermissionOverwrites,
} from "discord.js";
import type { Services } from "../database/session.ts";
import { i18n, serverLanguage, type Language } from "../i18n/index.ts";
import { safe } from "../commands/details.ts";
import { record, destination, type AuditAction } from "./audit.ts";
import type { eventManager } from "./events.ts";

const user = (id: string) => "<@" + id + ">";
const channel = (id: string) => "<#" + id + ">";
const entity = (item: { id: string; name: string }, previous?: string) =>
  (previous && previous !== item.name ? safe(previous) + " → " : "") +
  safe(item.name) +
  " · " +
  item.id;
function state(value: boolean | null, lng: Language) {
  return value ? i18n.t("auditEnabled", { lng }) : i18n.t("auditDisabled", { lng });
}
function change(old: unknown, value: unknown, lng: Language, timestamp = false) {
  const display = (v: unknown) => {
    if (v == null || v === "") return i18n.t("auditMissing", { lng });
    if (
      timestamp &&
      typeof v === "string" &&
      /^\d{4}-\d\d-\d\dT/.test(v) &&
      Number.isFinite(Date.parse(v))
    )
      return "<t:" + Math.floor(Date.parse(v) / 1000) + ":f>";
    return typeof v === "string" ? safe(v) : i18n.t("auditMissing", { lng });
  };
  return display(old) + " → " + display(value);
}

function assetChange(old: string | null, current: string | null, lng: Language) {
  const short = (value: string | null) => (value ? value.slice(0, 8) : null);
  return change(short(old), short(current), lng);
}

function external(entry: GuildAuditLogsEntry): AuditAction | undefined {
  switch (entry.action) {
    case A.MemberKick:
      return "kick";
    case A.MemberBanAdd:
      return "ban";
    case A.MemberBanRemove:
      return "unban";
    case A.MessageBulkDelete:
      return "clear";
    case A.MemberUpdate: {
      const timeout = entry.changes.find((c) => c.key === "communication_disabled_until");
      if (timeout)
        return timeout.new && Date.parse(String(timeout.new)) > entry.createdTimestamp
          ? "timeout"
          : "untimeout";
      if (entry.changes.some((c) => c.key === "nick")) return "nickname";
    }
  }
}

function permissionDiff(a: bigint, b: bigint) {
  const removed = new PermissionsBitField(a & ~b).toArray().map((name) => "-" + name);
  const added = new PermissionsBitField(b & ~a).toArray().map((name) => "+" + name);
  return [...removed, ...added].join(", ") || a + " → " + b;
}

function permissionChanges(
  before: ReadonlyMap<string, PermissionOverwrites>,
  after: ReadonlyMap<string, PermissionOverwrites>,
  lng: Language,
) {
  const lines: string[] = [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(id);
    const current = after.get(id);
    for (const key of ["allow", "deny"] as const) {
      const a = old?.[key].bitfield ?? 0n;
      const b = current?.[key].bitfield ?? 0n;
      if (a !== b)
        lines.push(
          [
            id,
            key === "allow" ? i18n.t("auditAllow", { lng }) : i18n.t("auditDeny", { lng }),
            permissionDiff(a, b),
          ].join(" · "),
        );
    }
  }
  return lines.join("\n");
}
export function auditEvents(events: ReturnType<typeof eventManager>, services: Services) {
  events.listen(Events.GuildAuditLogEntryCreate, async (entry, guild) => {
    const action = external(entry);
    if (
      !action ||
      entry.executorId === guild.client.user.id ||
      !guild.members.me?.permissions.has(P.ViewAuditLog)
    )
      return;
    const lng = serverLanguage(guild.id);
    const actor = entry.executorId,
      target = entry.targetId;
    const values = entry.changes
      .filter((c) => c.key === "nick" || c.key === "communication_disabled_until")
      .map((c) => change(c.old, c.new, lng, c.key === "communication_disabled_until"));
    const count = entry.extra && "count" in entry.extra ? Number(entry.extra.count) : 0;
    const body = [
      target &&
        i18n.t("auditTarget", { lng }) +
          " · " +
          (action === "clear" ? channel(target) : user(target)),
      actor && i18n.t("moderator", { lng }) + " · " + user(actor),
      ...values,
      count && i18n.t("messagesDeleted", { lng, total: count }),
      entry.reason && i18n.t("reasonLabel", { lng }) + " · " + safe(entry.reason),
    ]
      .filter(Boolean)
      .join("\n");
    await record(services, guild, "moderation", {
      action,
      id: "discord:" + entry.id,
      actor,
      target,
      time: entry.createdTimestamp,
      body: body || entry.id,
      avatar: entry.executor?.displayAvatarURL({ size: 128 }),
    });
  });

  events.listen(Events.GuildMemberUpdate, async (before, after) => {
    const { guild, id } = after;
    const dest = await destination(services, guild, "identity");
    if (!dest) return;
    const lng = serverLanguage(guild.id);
    const send = (action: AuditAction, details = "") =>
      record(
        services,
        guild,
        "identity",
        {
          action,
          target: id,
          avatar: after.displayAvatarURL({ size: 128 }),
          body: user(id) + "\n" + details,
        },
        dest,
      );
    if (before.partial) return send("profile");
    const changes = [
      ...before.roles.cache
        .filter((r) => !after.roles.cache.has(r.id))
        .map((r) => "- " + safe(r.name)),
      ...after.roles.cache
        .filter((r) => !before.roles.cache.has(r.id))
        .map((r) => "+ " + safe(r.name)),
    ];
    if (changes.length) await send("roles", changes.join(", "));
    if (before.nickname !== after.nickname)
      await send(
        "nickname",
        change(
          before.nickname ?? i18n.t("noNickname", { lng }),
          after.nickname ?? i18n.t("noNickname", { lng }),
          lng,
        ),
      );
    if (before.avatar !== after.avatar)
      await send("avatar", assetChange(before.avatar, after.avatar, lng));
    if (before.premiumSinceTimestamp !== after.premiumSinceTimestamp)
      await send(after.premiumSinceTimestamp ? "boost" : "unboost");
  });
  events.listen(Events.UserUpdate, async (before, after) => {
    if (
      before.username === after.username &&
      before.globalName === after.globalName &&
      before.avatar === after.avatar
    )
      return;
    for (const guild of after.client.guilds.cache.values()) {
      if (!guild.members.cache.has(after.id)) continue;
      const lng = serverLanguage(guild.id);
      for (const key of ["username", "globalName", "avatar"] as const) {
        if (before[key] === after[key]) continue;
        await record(services, guild, "identity", {
          action: key === "avatar" ? "avatar" : "name",
          target: after.id,
          avatar: after.displayAvatarURL({ size: 128 }),
          body:
            user(after.id) +
            " · " +
            (key === "avatar"
              ? assetChange(before.avatar, after.avatar, lng)
              : change(before[key], after[key], lng)),
        });
      }
    }
  });
  events.listen(Events.VoiceStateUpdate, async (before, after) => {
    const { guild, id } = after;
    const lng = serverLanguage(guild.id);
    const none = i18n.t("outsideVoice", { lng });
    const from = before.channelId ? channel(before.channelId) : none;
    const to = after.channelId ? channel(after.channelId) : none;
    if (before.channelId !== after.channelId)
      await record(services, guild, "voice", {
        action: "voice",
        target: id,
        body: user(id) + " · " + from + " → " + to,
      });
    for (const key of ["serverMute", "serverDeaf"] as const) {
      if (before[key] != null && after[key] != null && before[key] !== after[key])
        await record(services, guild, "voice", {
          action: key === "serverMute" ? "voiceMute" : "deaf",
          target: id,
          body:
            user(id) + " · " + to + "\n" + state(before[key], lng) + " → " + state(after[key], lng),
        });
    }
  });

  function structure(
    guild: Guild,
    action: AuditAction,
    item: { name: string; id: string },
    previous?: string,
    extra = "",
  ) {
    return record(services, guild, "structure", {
      action,
      target: item.id,
      body: entity(item, previous) + extra,
    });
  }
  events.listen(Events.GuildRoleCreate, (item) => structure(item.guild, "roleCreate", item));
  events.listen(Events.GuildRoleDelete, (item) => structure(item.guild, "roleDelete", item));
  events.listen(Events.GuildRoleUpdate, (old, item) => {
    const perm = old.permissions.bitfield !== item.permissions.bitfield;
    return structure(
      item.guild,
      perm ? "permissions" : "roleUpdate",
      item,
      old.name,
      perm ? "\n" + permissionDiff(old.permissions.bitfield, item.permissions.bitfield) : "",
    );
  });
  events.listen(Events.ChannelCreate, (item) => structure(item.guild, "channelCreate", item));
  events.listen(Events.ChannelDelete, (item) => {
    if (!item.isDMBased()) return structure(item.guild, "channelDelete", item);
  });
  events.listen(Events.ChannelUpdate, (old, item) => {
    if (item.isDMBased() || old.isDMBased()) return;
    const permissions = permissionChanges(
      old.permissionOverwrites.cache,
      item.permissionOverwrites.cache,
      serverLanguage(item.guild.id),
    );
    return structure(
      item.guild,
      permissions ? "permissions" : "channelUpdate",
      item,
      old.name,
      permissions ? "\n" + permissions : "",
    );
  });
  events.listen(Events.GuildUpdate, (old, guild) => {
    const lng = serverLanguage(guild.id);
    const details = [
      old.icon !== guild.icon &&
        i18n.t("auditIcon", { lng }) + " · " + assetChange(old.icon, guild.icon, lng),
      old.banner !== guild.banner &&
        i18n.t("auditBanner", { lng }) + " · " + assetChange(old.banner, guild.banner, lng),
    ].filter(Boolean);
    if (details.length || old.name !== guild.name)
      return structure(guild, "guild", guild, old.name, "\n" + details.join("\n"));
  });
  events.listen(Events.GuildEmojiCreate, (item) =>
    structure(item.guild, "emojiCreate", { id: item.id, name: item.name ?? item.id }),
  );
  events.listen(Events.GuildEmojiDelete, (item) =>
    structure(item.guild, "emojiDelete", { id: item.id, name: item.name ?? item.id }),
  );
  events.listen(Events.GuildEmojiUpdate, (old, item) =>
    structure(
      item.guild,
      "emojiUpdate",
      { id: item.id, name: item.name ?? item.id },
      old.name ?? old.id,
    ),
  );
  events.listen(Events.GuildStickerCreate, (item) => {
    if (item.guild) return structure(item.guild, "stickerCreate", item);
  });
  events.listen(Events.GuildStickerDelete, (item) => {
    if (item.guild) return structure(item.guild, "stickerDelete", item);
  });
  events.listen(Events.GuildStickerUpdate, (old, item) => {
    if (item.guild) return structure(item.guild, "stickerUpdate", item, old.name);
  });

  function message(item: Message | PartialMessage, edited: boolean) {
    if (!item.guild || item.author?.id === item.client.user.id) return;
    const action = edited ? "edit" : "delete";
    return record(services, item.guild, "messages", {
      action,
      id: action + ":" + item.id + ":" + (item.editedTimestamp ?? 0),
      source: item.channelId,
      target: item.author?.id,
      body: [channel(item.channelId), item.id, item.author && user(item.author.id)]
        .filter(Boolean)
        .join(" · "),
    });
  }
  events.listen(Events.MessageDelete, (item) => message(item, false));
  events.listen(Events.MessageUpdate, (before, after) => {
    if (after.editedTimestamp && before.editedTimestamp !== after.editedTimestamp)
      return message(after, true);
  });
  events.listen(Events.MessageBulkDelete, async (messages, source) => {
    const dest = await destination(services, source.guild, "messages");
    if (!dest) return;
    await record(
      services,
      source.guild,
      "messages",
      {
        action: "clear",
        source: source.id,
        target: source.id,
        body:
          i18n.t("messagesDeleted", {
            lng: serverLanguage(source.guild.id),
            total: messages.size,
          }) +
          " · " +
          channel(source.id),
      },
      dest,
    );
  });
}
