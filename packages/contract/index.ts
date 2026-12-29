import { z } from "zod";
export const snowflake = z.string().regex(/^[1-9]\d{16,19}$/);
const revision = z.int().nonnegative();
// Omitted keeps the current file, null removes it, UUID consumes a verified upload.
const image = z.uuid().nullable().optional();
export const mediaPurpose = z.enum(["card", "welcome", "farewell"]);
export type MediaPurpose = z.infer<typeof mediaPurpose>;
export const mediaRequest = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("upload"), purpose: mediaPurpose, revision }),
  z.strictObject({ operation: z.literal("preview"), purpose: mediaPurpose, revision }),
  z.strictObject({ operation: z.literal("status"), purpose: mediaPurpose, revision, id: z.uuid() }),
]);
export type MediaRequest = z.infer<typeof mediaRequest>;
export const mediaEnvelope = z.strictObject({
  kind: z.literal("media"),
  request: mediaRequest,
  recipient: z
    .string()
    .max(200)
    .regex(/^[A-Za-z0-9_-]+$/),
});
export type MediaEnvelope = z.infer<typeof mediaEnvelope>;
export type MediaReply =
  | { ok: true; sealed: string }
  | { ok: false; error: "denied" | "invalid" | "conflict" | "unavailable" | "limited" };
const channel = snowflake.nullable();
const range = (min: number, max: number) => z.int().min(min).max(max);
export const formats = [
  "Lv {level}",
  "Lvl. {level}",
  "Level {level}",
  "Nível {level}",
  "✦ {level}",
  "【Lv {level}】",
] as const;
export const themes = [
  "auto",
  "moon",
  "lagoon",
  "azure",
  "sakura",
  "ember",
  "gold",
  "minimal",
] as const;
export const rules = [
  "flood",
  "repeat",
  "mentions",
  "invite",
  "links",
  "domains",
  "words",
  "caps",
  "emoji",
] as const;
export const groups = ["messages", "membership", "identity", "structure", "voice"] as const;
export const locales = ["pt-BR", "en-US", "es-ES"] as const;
const roles = z.array(snowflake).max(10);
const unique = <T>(values: T[]) => new Set(values).size === values.length;
const text = z.string().trim().max(4000);
const greeting = { revision, channel, text: z.string().trim().max(1500), image };
export const settings = {
  language: z.strictObject({ kind: z.literal("language"), locale: z.enum(locales).nullable() }),
  card: z.strictObject({
    kind: z.literal("card"),
    revision,
    theme: z.enum(themes),
    accent: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .nullable(),
    image,
  }),
  welcome: z.strictObject({ kind: z.literal("welcome"), ...greeting }),
  farewell: z.strictObject({
    kind: z.literal("farewell"),
    ...greeting,
    reasons: z
      .array(z.enum(["leave", "kick", "ban"]))
      .max(3)
      .refine(unique),
  }),
  roles: z.strictObject({
    kind: z.literal("roles"),
    revision,
    humans: roles.refine(unique),
    bots: roles.refine(unique),
    selectable: roles.refine(unique),
  }),
  reaction: z.strictObject({
    kind: z.literal("reaction"),
    revision,
    channel,
    message: channel,
    title: z.string().trim().max(90),
    emoji: z.string().trim().max(100),
    role: channel,
  }),
  voice: z.strictObject({ kind: z.literal("voice"), revision, channel }),
  levels: z.strictObject({
    kind: z.literal("levels"),
    revision,
    enabled: z.boolean(),
    format: z.enum(formats),
    colors: z.boolean(),
    max: range(1, 240),
    message: range(0, 100),
    voice: range(0, 30),
    cooldown: range(15, 600),
    daily: range(50, 10000),
    announce: channel,
  }),
  protection: z.strictObject({
    kind: z.literal("protection"),
    revision,
    mode: z.enum(["off", "simulate", "delete"]),
    filters: z.array(z.enum(rules)).max(9).refine(unique),
    words: text,
    domains: text,
  }),
  raid: z.strictObject({
    kind: z.literal("raid"),
    revision,
    mode: z.enum(["off", "simulate", "active"]),
    joins: range(3, 100),
    seconds: range(5, 120),
    ageHours: range(0, 720),
    minutes: range(1, 60),
    channels: z.array(snowflake).max(10).refine(unique),
  }),
  events: z.strictObject({
    kind: z.literal("events"),
    revision,
    channel,
    groups: z.array(z.enum(groups)).max(5).refine(unique),
  }),
  logs: z.strictObject({ kind: z.literal("logs"), revision, channel }),
};
export const action = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("notice"), id: z.uuid(), all: z.boolean() }),
  z.strictObject({
    kind: z.literal("read"),
    page: z
      .strictObject({
        source: z.enum(["ranking", "cases", "audit", "notices"]),
        index: range(0, 9999),
      })
      .optional(),
    operationId: z.uuid().optional(),
  }),
  z.strictObject({
    kind: z.literal("moderate"),
    operationId: z.uuid().optional(),
    target: snowflake,
    operation: z.enum(["warn", "timeout", "untimeout"]),
    reason: z.string().trim().min(1).max(300),
    minutes: range(1, 40320),
    confirmed: z.literal(true),
  }),
  ...Object.values(settings),
]);
export type Action = z.infer<typeof action>;
const count = z.int().nonnegative();
const option = z.object({ id: snowflake, name: z.string() });
const dailyActivity = z.object({
  day: count,
  messages: count,
  joins: count,
  leaves: count,
  voiceEntries: count,
});
const history = z.object({ day: count, chat: count, voice: count });
const entry = z.object({
  action: z.string(),
  actorId: snowflake.nullish(),
  targetId: snowflake.nullish(),
  createdAt: z.iso.datetime({ offset: true }),
});
export const moderationStatus = z.enum(["pending", "done", "failed", "unknown"]);
const caseEntry = entry.extend({
  id: snowflake.optional(),
  operationId: z.uuid().optional(),
  status: moderationStatus.optional(),
  notificationFailed: z.boolean().optional(),
});
export type CaseEntry = z.infer<typeof caseEntry>;
const { language, card, ...adminSettings } = settings;
const diagnosticSection = z.enum([
  "welcome",
  "farewell",
  "roles",
  "logs",
  "reaction",
  "events",
  "levels",
  "voice",
  "protection",
  "raid",
]);
const diagnosticCode = z.enum([
  "channelMissing",
  "channelAccess",
  "roleMissing",
  "roleAccess",
  "logAccess",
  "deleteAccess",
  "timeoutAccess",
  "lockAccess",
]);
export const noticeItem = z.object({
  id: z.uuid(),
  section: diagnosticSection,
  code: diagnosticCode.or(z.enum(["raidAlert", "deliveryFailure"])),
  createdAt: z.iso.datetime(),
  read: z.boolean(),
  resolved: z.boolean(),
});
const diagnostics = z.object({
  checkedAt: z.iso.datetime(),
  language: z.enum(locales).nullable(),
  ping: count.optional(),
  status: z.enum(["healthy", "attention", "offline", "unknown"]),
  issues: z.array(z.object({ section: diagnosticSection, code: diagnosticCode })),
});
export type Diagnostics = z.infer<typeof diagnostics>;
export const snapshot = z.object({
  media: z.partialRecord(mediaPurpose, z.boolean()).optional(),
  server: option.extend({ members: count }),
  player: option.extend({
    earned: z.array(z.string()).optional(),
    total: count,
    level: count,
    place: count,
    base: count,
    next: count,
  }),
  history: z.array(history),
  ranking: z.array(
    option.extend({
      total: count,
      place: count,
      level: count.optional(),
      avatar: z
        .string()
        .regex(/^https:\/\/cdn\.discordapp\.com\//)
        .optional(),
    }),
  ),
  rankingSize: count.optional(),
  personal: z.object({ language, card }),
  admin: z
    .object({
      settings: z.object(adminSettings),
      diagnostics: diagnostics.optional(),
      inbox: z.object({ items: z.array(noticeItem), unread: count, more: z.boolean() }).optional(),
      channels: z.array(option),
      privateChannels: z.array(option),
      hubs: z.array(option),
      roles: z.array(option),
      reactions: z.array(
        z.object({
          channel: snowflake,
          message: snowflake,
          pairs: z.array(z.object({ emoji: z.string(), role: snowflake })),
        }),
      ),
      activity: z.array(dailyActivity),
      cases: z.array(caseEntry),
      moderationTracking: z.literal(true).optional(),
      operation: caseEntry.optional(),
      audit: z.array(entry),
      moreCases: z.boolean().optional(),
      moreAudit: z.boolean().optional(),
    })
    .optional(),
});
export const replyError = z.enum(["denied", "invalid", "conflict", "unavailable", "limited"]);
export const reply = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), data: snapshot }),
  z.object({ ok: z.literal(false), error: replyError }),
]);
export type Option = z.infer<typeof option>;
export type DailyActivity = z.infer<typeof dailyActivity>;
export type History = z.infer<typeof history>;
export type ActivityEntry = z.infer<typeof entry>;
export type Settings = { [K in keyof typeof settings]: z.infer<(typeof settings)[K]> };
export type Snapshot = z.infer<typeof snapshot>;
export type Reply = z.infer<typeof reply>;
