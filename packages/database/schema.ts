import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  uuid,
  integer,
  jsonb,
  uniqueIndex,
  check,
  primaryKey,
  pgTable,
  pgEnum,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { locales, type themes } from "@fernn/contract";
import type { RaidLock, Automation, IconState } from "@fernn/contract/settings";
type Theme = (typeof themes)[number];
export const language = pgEnum("language", locales);
const instant = (name: string) => timestamp(name, { withTimezone: true });

export const guilds = pgTable(
  "guilds",
  {
    id: text("id").primaryKey(),
    joinedAt: instant("joined_at").notNull().defaultNow(),
    leftAt: instant("left_at"),
  },
  (t) => [check("guild_id_valid", sql`${t.id} ~ '^[1-9][0-9]{16,19}$'`)],
);

// Keep the row after a guild is deleted so the collector can reclaim its object.
export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    guildId: text("guild_id").notNull(),
    scope: text("scope").notNull(),
    objectId: text("object_id").unique().notNull(),
    sha256: text("sha256").notNull(),
    mime: text("mime").notNull(),
    size: integer("size_bytes").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    frames: integer("frames").notNull(),
    state: text("state").$type<"ready" | "deleting">().notNull().default("ready"),
    createdAt: instant("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("media_content").on(t.guildId, t.scope, t.sha256),
    check(
      "media_size",
      sql`${t.size} BETWEEN 512 AND 5242880 AND (${t.scope} NOT LIKE 'rank:%' OR ${t.size}<=1048576)`,
    ),
    check("media_state", sql`${t.state} IN ('ready','deleting')`),
  ],
);
export const mediaUploads = pgTable(
  "media_uploads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    actor: text("actor").notNull(),
    purpose: text("purpose").$type<"welcome" | "farewell" | "card">().notNull(),
    revision: integer("revision").notNull(),
    status: text("status")
      .$type<"issued" | "processing" | "ready" | "invalid" | "unavailable">()
      .notNull()
      .default("issued"),
    assetId: uuid("asset_id").references(() => mediaAssets.id),
    createdAt: instant("created_at").defaultNow().notNull(),
    expiresAt: instant("expires_at").notNull(),
  },
  (t) => [
    index("media_upload_expiry").on(t.expiresAt),
    index("media_upload_owner").on(t.actor, t.createdAt),
  ],
);
export const guildSettings = pgTable("guild_settings", {
  guildId: text("guild_id")
    .primaryKey()
    .references(() => guilds.id, { onDelete: "cascade" }),
  language: language("language"),
  logChannelId: text("log_channel_id"),
  welcomeAssetId: uuid("welcome_asset_id").references(() => mediaAssets.id),
  farewellAssetId: uuid("farewell_asset_id").references(() => mediaAssets.id),
  automation: jsonb("automation").$type<Automation>().notNull().default({}),
  revision: integer("automation_revision").notNull().default(0),
  updatedAt: instant("updated_at").defaultNow().notNull(),
});

export const auditEvents = pgTable(
  "audit_events",
  {
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    group: text("category").notNull(),
    action: text("action").notNull(),
    actorId: text("actor_id"),
    targetId: text("target_id"),
    body: text("body").notNull(),
    createdAt: instant("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.guildId, t.id] }),
    index("audit_recent").on(t.guildId, t.createdAt),
    index("audit_actor").on(t.guildId, t.actorId, t.createdAt),
    index("audit_target").on(t.guildId, t.targetId, t.createdAt),
  ],
);
export type RoomAccess = { locked: boolean; allow: string[]; deny: string[] };
export const voiceRooms = pgTable(
  "voice_rooms",
  {
    channelId: text("channel_id").primaryKey(),
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    hubId: text("hub_id").notNull(),
    ownerId: text("owner_id").notNull(),
    access: jsonb("access").$type<RoomAccess>().notNull(),
  },
  (t) => [
    index("voice_rooms_guild").on(t.guildId),
    check("room_is_not_hub", sql`${t.channelId} <> ${t.hubId}`),
  ],
);
export const reactionGrants = pgTable(
  "reaction_grants",
  {
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    messageId: text("message_id").notNull(),
    userId: text("user_id").notNull(),
    roleId: text("role_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.guildId, t.messageId, t.userId, t.roleId] })],
);

export const userSettings = pgTable(
  "user_settings",
  {
    userId: text("user_id").primaryKey(),
    language: language("language").notNull(),
    updatedAt: instant("updated_at").defaultNow().notNull(),
  },
  (t) => [check("user_id_valid", sql`${t.userId} ~ '^[1-9][0-9]{16,19}$'`)],
);

export const actionType = pgEnum("moderation_action", [
  "ban",
  "unban",
  "kick",
  "timeout",
  "untimeout",
  "nickname",
  "warn",
  "clearwarnings",
  "clear",
  "lock",
  "unlock",
  "slowmode",
]);
export const caseStatus = pgEnum("case_status", ["pending", "done", "failed", "unknown"]);
export const cases = pgTable(
  "moderation_cases",
  {
    id: text("id").primaryKey(),
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    moderatorId: text("moderator_id").notNull(),
    targetId: text("target_id").notNull(),
    action: actionType("action").notNull(),
    reason: text("reason").notNull(),
    seconds: integer("seconds"),
    detail: text("detail"),
    expiresAt: instant("expires_at"),
    reversedBy: text("reversed_by"),
    operationId: uuid("operation_id"),
    requestedMinutes: integer("requested_minutes"),
    notificationFailed: boolean("notification_failed"),
    status: caseStatus("status").default("pending").notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("moderation_web_operation").on(t.guildId, t.moderatorId, t.operationId),
    index("moderation_history").on(t.guildId, t.createdAt),
    index("moderation_target").on(t.guildId, t.targetId, t.action),
    uniqueIndex("moderation_active_lock")
      .on(t.guildId, t.targetId)
      .where(sql`"action"='lock' and "status"='done' and "reversed_by" is null`),
    check(
      "case_ids_valid",
      sql`${t.id} ~ '^[1-9][0-9]{16,19}$' and ${t.moderatorId} ~ '^[1-9][0-9]{16,19}$' and ${t.targetId} ~ '^[1-9][0-9]{16,19}$'`,
    ),
  ],
);

export const iconRotations = pgTable(
  "icon_rotations",
  {
    guildId: text("guild_id")
      .primaryKey()
      .references(() => guilds.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    state: jsonb("state").$type<IconState>().notNull(),
    dueAt: instant("due_at"),
    lockedUntil: instant("locked_until"),
  },
  (t) => [index("icon_due").on(t.dueAt)],
);
export const iconFiles = pgTable(
  "icon_files",
  {
    guildId: text("guild_id")
      .notNull()
      .references(() => iconRotations.guildId, { onDelete: "cascade" }),
    id: text("id").notNull(),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => mediaAssets.id),
  },
  (t) => [primaryKey({ columns: [t.guildId, t.id] })],
);

export const raidIncidents = pgTable(
  "raid_incidents",
  {
    guildId: text("guild_id")
      .primaryKey()
      .references(() => guilds.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    until: instant("until").notNull(),
    retryAt: instant("retry_at"),
    locks: jsonb("locks").$type<RaidLock[]>().notNull(),
  },
  (t) => [index("raid_expiry").on(t.until)],
);

export const strikes = pgTable(
  "automod_strikes",
  {
    id: text("id").primaryKey(),
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    targetId: text("target_id").notNull(),
    simulated: boolean("simulated").notNull(),
    createdAt: instant("created_at").notNull(),
    expiresAt: instant("expires_at").notNull(),
  },
  (t) => [
    index("strike_target").on(t.guildId, t.targetId, t.simulated, t.createdAt),
    index("strike_expiry").on(t.expiresAt),
  ],
);

export const xpMembers = pgTable(
  "xp_members",
  {
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    total: bigint("total", { mode: "number" }).notNull().default(0),
    day: integer("day").notNull().default(0),
    earned: integer("earned").notNull().default(0),
    lastChat: instant("last_chat"),
    lastVoice: instant("last_voice"),
    grants: jsonb("grants").$type<string[]>().notNull().default([]),
    syncAt: instant("sync_at"),
  },
  (t) => [
    primaryKey({ columns: [t.guildId, t.userId] }),
    index("xp_rank").on(t.guildId, t.total),
    index("xp_sync").on(t.syncAt),
    check("xp_nonnegative", sql`${t.total} >= 0 and ${t.earned} >= 0`),
  ],
);
export const xpDaily = pgTable(
  "xp_daily",
  {
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    day: integer("day").notNull(),
    chat: integer("chat").notNull(),
    voice: integer("voice").notNull(),
    adjustment: bigint("adjustment", { mode: "number" }).notNull(),
    total: bigint("total", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.guildId, t.userId, t.day] })],
);
export const xpRoles = pgTable(
  "xp_roles",
  {
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    level: integer("level").notNull(),
    roleId: text("role_id").notNull().unique(),
    name: text("name").notNull(),
    color: integer("color").notNull(),
  },
  (t) => [primaryKey({ columns: [t.guildId, t.level] })],
);

export const rankCards = pgTable(
  "rank_cards",
  {
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    revision: integer("revision").notNull(),
    theme: text("theme").$type<Theme>().notNull(),
    accent: text("accent"),
    backgroundAssetId: uuid("background_asset_id").references(() => mediaAssets.id),
  },
  (t) => [
    primaryKey({ columns: [t.guildId, t.userId] }),
    check("rank_accent_valid", sql`${t.accent} ~ '^#[A-Fa-f0-9]{6}$'`),
  ],
);

export const guildActivity = pgTable(
  "guild_activity",
  {
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    day: integer("day").notNull(),
    messages: integer("messages").notNull().default(0),
    joins: integer("joins").notNull().default(0),
    leaves: integer("leaves").notNull().default(0),
    voiceEntries: integer("voice_entries").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.guildId, t.day] })],
);

export const dashboardNotices = pgTable(
  "dashboard_notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    key: text("event_key").notNull(),
    section: text("section").notNull(),
    code: text("code").notNull(),
    createdAt: instant("created_at").defaultNow().notNull(),
    lastSeen: instant("last_seen").defaultNow().notNull(),
    resolvedAt: instant("resolved_at"),
  },
  (t) => [
    uniqueIndex("dashboard_open_event")
      .on(t.guildId, t.key)
      .where(sql`${t.resolvedAt} is null`),
    index("dashboard_notice_history").on(t.guildId, t.createdAt, t.id),
    index("dashboard_notice_expiry").on(t.lastSeen),
  ],
);
export const dashboardReads = pgTable(
  "dashboard_notice_reads",
  {
    noticeId: uuid("notice_id")
      .notNull()
      .references(() => dashboardNotices.id, { onDelete: "cascade" }),
    actorId: text("actor_id").notNull(),
    readAt: instant("read_at").defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.noticeId, t.actorId] })],
);
