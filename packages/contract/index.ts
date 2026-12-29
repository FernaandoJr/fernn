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
export const action = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("read") }),
  z.strictObject({
    kind: z.literal("moderate"),
    target: snowflake,
    operation: z.enum(["warn", "timeout", "untimeout"]),
    reason: z.string().trim().min(1).max(300),
    minutes: range(1, 40320),
    confirmed: z.literal(true),
  }),
  z.strictObject({ kind: z.literal("language"), locale: z.enum(locales).nullable() }),
  z.strictObject({
    kind: z.literal("card"),
    revision,
    theme: z.enum(themes),
    accent: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .nullable(),
    image,
  }),
  z.strictObject({ kind: z.literal("welcome"), ...greeting }),
  z.strictObject({
    kind: z.literal("farewell"),
    ...greeting,
    reasons: z
      .array(z.enum(["leave", "kick", "ban"]))
      .max(3)
      .refine(unique),
  }),
  z.strictObject({
    kind: z.literal("roles"),
    revision,
    humans: roles.refine(unique),
    bots: roles.refine(unique),
    selectable: roles.refine(unique),
  }),
  z.strictObject({
    kind: z.literal("reaction"),
    revision,
    channel,
    message: channel,
    title: z.string().trim().max(90),
    emoji: z.string().trim().max(100),
    role: channel,
  }),
  z.strictObject({ kind: z.literal("voice"), revision, channel }),
  z.strictObject({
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
  z.strictObject({
    kind: z.literal("protection"),
    revision,
    mode: z.enum(["off", "simulate", "delete"]),
    filters: z.array(z.enum(rules)).max(9).refine(unique),
    words: text,
    domains: text,
  }),
  z.strictObject({
    kind: z.literal("raid"),
    revision,
    mode: z.enum(["off", "simulate", "active"]),
    joins: range(3, 100),
    seconds: range(5, 120),
    ageHours: range(0, 720),
    minutes: range(1, 60),
    channels: z.array(snowflake).max(10).refine(unique),
  }),
  z.strictObject({
    kind: z.literal("events"),
    revision,
    channel,
    groups: z.array(z.enum(groups)).max(5).refine(unique),
  }),
  z.strictObject({ kind: z.literal("logs"), revision, channel }),
]);
export type Action = z.infer<typeof action>;
export type Option = { id: string; name: string };
export type DailyActivity = {
  day: number;
  messages: number;
  joins: number;
  leaves: number;
  voiceEntries: number;
};
export type History = { day: number; chat: number; voice: number };
export type Settings = {
  [K in Exclude<Action["kind"], "read" | "moderate">]: Extract<Action, { kind: K }>;
};
export type ActivityEntry = {
  action: string;
  actorId?: string | null;
  targetId?: string | null;
  createdAt: string;
};
export type Snapshot = {
  media?: Partial<Record<MediaPurpose, boolean>>;
  server: Option & { members: number };
  player: Option & { total: number; level: number; place: number; base: number; next: number };
  history: History[];
  ranking: (Option & { total: number; place: number })[];
  personal: Pick<Settings, "card" | "language">;
  admin?: {
    settings: Omit<Settings, "card" | "language">;
    channels: Option[];
    privateChannels: Option[];
    hubs: Option[];
    roles: Option[];
    reactions: { channel: string; message: string; pairs: { emoji: string; role: string }[] }[];
    activity: DailyActivity[];
    cases: ActivityEntry[];
    audit: ActivityEntry[];
  };
};
export type Reply =
  | { ok: true; data: Snapshot }
  | { ok: false; error: "denied" | "invalid" | "conflict" | "unavailable" | "limited" };
