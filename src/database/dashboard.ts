import { checkedTarget } from "../interactions/permissions.ts";
import { notify } from "../commands/records.ts";
import { DiscordAPIError, SnowflakeUtil } from "discord.js";
import { publishReaction } from "../commands/reaction-settings.ts";
import { reactionEmoji } from "../discord/reactions.ts";
import { serverLanguage } from "../i18n/index.ts";
import {
  ChannelType,
  PermissionFlagsBits as P,
  type Guild,
  type GuildMember,
  type Client,
} from "discord.js";
import { and, desc, eq, gte } from "drizzle-orm";
import {
  action,
  formats,
  snowflake,
  type Action,
  type Reply,
  type Snapshot,
} from "@fernn/contract";
import { privateChannel } from "../discord/audit.ts";
import { assignable } from "../commands/roles.ts";
import { greeting } from "../discord/greetings.ts";
import { canLock } from "../discord/emergency.ts";
import { raidDefaults } from "../discord/raid.ts";
import { voicePermissions, canUseHub } from "../discord/voice.ts";
import { levelDefaults, levelOf, threshold } from "../discord/levels.ts";
import { withLevelRoles } from "../discord/level-roles.ts";
import { defaults, parseList, protectionIssue } from "../discord/filters.ts";
import { currentPreferences, rememberLanguage, type Language } from "../i18n/index.ts";
import type { Services } from "./session.ts";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { BannerWrite, Snapshot as Config } from "./automation.ts";
import { utcDay } from "./xp.ts";
import { guildActivity, auditEvents, cases, guildSettings } from "./schema.ts";
type DB = PgDatabase<PgQueryResultHKT>;
const denied = { ok: false, error: "denied" } as const;
const invalid = { ok: false, error: "invalid" } as const;
const conflict = { ok: false, error: "conflict" } as const;
export function canAccess(actor: GuildMember, kind: Action["kind"]) {
  return (
    !actor.user.bot &&
    !actor.pending &&
    (["read", "language", "card"].includes(kind) || actor.permissions.has(P.Administrator))
  );
}
function options(guild: Guild, actor: GuildMember) {
  const me = guild.members.me;
  const channels = [],
    privateChannels = [],
    hubs = [];
  for (const dest of guild.channels.cache.values()) {
    if (!me || !dest.permissionsFor(actor)?.has(P.ViewChannel)) continue;
    const option = { id: dest.id, name: dest.name };
    if (
      dest.type === ChannelType.GuildText &&
      dest.permissionsFor(me).has(P.ViewChannel | P.SendMessages | P.AttachFiles)
    ) {
      channels.push(option);
      if (privateChannel(guild, dest.id)) privateChannels.push(option);
    }
    if (
      dest.type === ChannelType.GuildVoice &&
      canUseHub(dest, actor) &&
      dest.permissionsFor(me).has(voicePermissions)
    )
      hubs.push(option);
  }
  return {
    channels,
    privateChannels,
    hubs,
    roles: guild.roles.cache
      .filter((role) => !!assignable(guild, role.id, actor))
      .map(({ id, name }) => ({ id, name })),
  };
}
async function adminData(
  db: DB,
  guild: Guild,
  actor: GuildMember,
  config: Config,
): Promise<NonNullable<Snapshot["admin"]>> {
  const id = guild.id,
    { automation: a, revision } = config;
  const [activity, history, audit] = await Promise.all([
    db
      .select({
        day: guildActivity.day,
        messages: guildActivity.messages,
        joins: guildActivity.joins,
        leaves: guildActivity.leaves,
        voiceEntries: guildActivity.voiceEntries,
      })
      .from(guildActivity)
      .where(and(eq(guildActivity.guildId, id), gte(guildActivity.day, utcDay() - 29)))
      .orderBy(guildActivity.day),
    db
      .select({
        action: cases.action,
        targetId: cases.targetId,
        actorId: cases.moderatorId,
        createdAt: cases.createdAt,
      })
      .from(cases)
      .where(and(eq(cases.guildId, id), eq(cases.status, "done")))
      .orderBy(desc(cases.createdAt))
      .limit(20),
    db
      .select({
        action: auditEvents.action,
        actorId: auditEvents.actorId,
        targetId: auditEvents.targetId,
        createdAt: auditEvents.createdAt,
      })
      .from(auditEvents)
      .where(eq(auditEvents.guildId, id))
      .orderBy(desc(auditEvents.createdAt))
      .limit(20),
  ]);
  const levels = a.levels ?? levelDefaults(),
    protection = a.protection ?? defaults();
  return {
    ...options(guild, actor),
    activity,
    cases: history.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    audit: audit.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    reactions: (a.reactions ?? []).map(({ channel, message, pairs }) => ({
      channel,
      message,
      pairs,
    })),
    settings: {
      welcome: {
        kind: "welcome",
        revision,
        channel: a.welcome?.channel ?? null,
        text: a.welcome?.text ?? "",
      },
      farewell: {
        kind: "farewell",
        revision,
        channel: a.farewell?.channel ?? null,
        text: a.farewell?.text ?? "",
        reasons: a.farewell?.reasons ?? ["leave"],
      },
      reaction: {
        kind: "reaction",
        revision,
        channel: null,
        message: null,
        role: null,
        title: "",
        emoji: "",
      },
      roles: {
        kind: "roles",
        revision,
        humans: a.humans ?? [],
        bots: a.bots ?? [],
        selectable: a.selectable ?? [],
      },
      logs: { kind: "logs", revision, channel: config.logChannelId },
      events: {
        kind: "events",
        revision,
        channel: a.events?.channel ?? null,
        groups: a.events?.groups ?? [],
      },
      voice: { kind: "voice", revision, channel: a.voice ?? null },
      raid: { kind: "raid", revision, ...(a.raid ?? raidDefaults()) },
      protection: {
        kind: "protection",
        revision,
        mode: protection.mode,
        filters: protection.filters,
        words: protection.words.join("\n"),
        domains: protection.domains.join("\n"),
      },
      levels: {
        kind: "levels",
        revision,
        enabled: levels.enabled,
        colors: levels.colors,
        max: levels.max,
        voice: levels.voice,
        message: levels.message,
        cooldown: levels.cooldown,
        daily: levels.daily,
        announce: levels.announce ?? null,
        format: formats.find((format) => format === levels.format) ?? formats[0],
      },
    },
  };
}
export async function normalizeImage(image: string, card = false) {
  const bytes = Buffer.from(image, "base64");
  if (
    bytes.length > 1048576 ||
    !/^89504e47|^ffd8ff|^52494646|^47494638/.test(bytes.subarray(0, 4).toString("hex"))
  )
    return;
  const { default: sharp } = await import("sharp");
  try {
    const source = sharp(bytes, { limitInputPixels: 16000000, failOn: "warning", pages: 1 });
    const meta = await source.metadata();
    if (!["png", "jpeg", "webp", "gif"].includes(meta.format)) return;
    const result = await source
      .autoOrient()
      .resize(1200, card ? 480 : 800, { fit: card ? "cover" : "inside" })
      .timeout({ seconds: 5 })
      .webp({ quality: 86 })
      .toBuffer();
    if (result.length <= 1048576) return result;
  } catch {
    return;
  }
}
async function change(
  db: DB,
  services: Services,
  actor: GuildMember,
  config: Config,
  request: Exclude<Action, { kind: "read" }>,
) {
  const guild = actor.guild,
    id = guild.id,
    uid = actor.id;
  if (request.kind === "moderate") {
    const store = services.moderation;
    if (!store || !guild.members.me?.permissions.has(P.ModerateMembers)) return denied;
    const { target, operation, reason } = request;
    const locale = serverLanguage(id);
    const member = await checkedTarget(
      actor,
      operation === "warn" ? "warn" : "timeout",
      target,
      guild.client.user.id,
      locale,
    );
    if (
      typeof member === "string" ||
      member.user.bot ||
      (operation !== "warn" && !member.moderatable)
    )
      return denied;
    const seconds = operation === "timeout" ? request.minutes * 60 : null;
    const entry = {
      id: SnowflakeUtil.generate().toString(),
      guildId: id,
      moderatorId: uid,
      targetId: target,
      action: operation,
      reason,
      seconds,
      detail: null,
    };
    const cutoff = new Date();
    if (!(await store.begin(entry))) return conflict;
    try {
      if (operation !== "warn")
        await member.timeout(
          seconds === null ? null : seconds * 1000,
          "[" + entry.id + " · " + uid + "] " + reason,
        );
    } catch (error) {
      await store.finish(
        entry,
        error instanceof DiscordAPIError && error.status < 500 ? "failed" : "unknown",
        cutoff,
      );
      throw error;
    }
    const row = await store.finish(entry, "done", cutoff);
    await notify(
      { guild, guildId: id, client: guild.client, user: actor.user, locale },
      row,
      store,
      services,
    );
    return;
  }
  if (request.kind === "language") {
    if (!services.store) return invalid;
    const language = request.locale as Language | null;
    await services.store.setUserLanguage(uid, language);
    rememberLanguage("users", uid, language);
    return;
  }
  if (request.kind === "card") {
    if (!services.cards) return invalid;
    const card = await services.cards.read(id, uid);
    const background =
      request.image === undefined
        ? (card?.background ?? null)
        : request.image === null
          ? null
          : await normalizeImage(request.image, true);
    if (background === undefined) return invalid;
    return (await services.cards.save(id, uid, request.revision, {
      theme: request.theme,
      accent: request.accent,
      background,
    }))
      ? undefined
      : conflict;
  }
  const { revision } = config;
  if (request.revision !== revision) return conflict;
  const store = services.automation;
  if (!store) return invalid;
  const opt = options(guild, actor);
  const has = (list: { id: string }[], key: string) => list.some((row) => row.id === key);
  const draft = { ...config.automation };
  let banner: BannerWrite | undefined;
  switch (request.kind) {
    case "welcome":
    case "farewell": {
      const { kind, channel, text, image } = request;
      if (!channel) {
        delete draft[kind];
        break;
      }
      if (!has(opt.channels, channel) || (request.kind === "farewell" && !request.reasons.length))
        return invalid;
      const bytes = image ? await normalizeImage(image) : undefined;
      if (image && !bytes) return invalid;
      if (bytes) banner = { kind, bytes };
      const spec = {
        channel,
        text,
        image: bytes
          ? "attachment://banner.webp"
          : image === null
            ? ""
            : (draft[kind]?.image ?? ""),
        ...(request.kind === "farewell" ? { reasons: request.reasons } : {}),
      };
      if (!greeting(guild, uid, spec)) return invalid;
      draft[kind] = spec;
      break;
    }
    case "reaction": {
      const { channel, message, role, title } = request;
      const emoji = reactionEmoji(guild, request.emoji);
      if (!channel || !role || !emoji || (!message && !title)) return invalid;
      const result = await publishReaction(
        guild,
        serverLanguage(id),
        services,
        config,
        { managed: !message, message: message ?? "", channel, title, pairs: [{ emoji, role }] },
        actor,
      );
      return result.tone === "success" ? undefined : invalid;
    }
    case "voice":
      if (request.channel) {
        if (!has(opt.hubs, request.channel)) return invalid;
        draft.voice = request.channel;
      } else delete draft.voice;
      break;
    case "roles":
      for (const key of ["humans", "bots", "selectable"] as const) {
        if (request[key].some((role) => !assignable(guild, role, actor))) return invalid;
        draft[key] = request[key];
      }
      break;
    case "levels": {
      if (
        !services.xp ||
        (request.enabled && !guild.members.me?.permissions.has(P.ManageRoles)) ||
        (request.announce && !has(opt.channels, request.announce))
      )
        return invalid;
      const { kind: _kind, revision: _revision, ...levels } = request;
      const saved = await withLevelRoles(guild, () =>
        services.xp!.configure(id, config, { ...draft.levels, ...levels }),
      );
      store.invalidate(id);
      return saved ? undefined : conflict;
    }
    case "protection": {
      const words = parseList("words", request.words),
        domains = parseList("domains", request.domains);
      if (!words || !domains) return invalid;
      const protection = {
        ...(draft.protection ?? defaults()),
        domains,
        words,
        mode: request.mode,
        filters: request.filters,
      };
      if (
        protectionIssue(
          protection,
          !!services.messageContent,
          () => !!config.logChannelId && !!privateChannel(guild, config.logChannelId),
        ) ||
        (protection.mode === "delete" && !guild.members.me?.permissions.has(P.ManageMessages))
      )
        return invalid;
      draft.protection = protection;
      break;
    }
    case "raid": {
      const { kind: _kind, revision: _revision, ...raid } = request;
      if (
        raid.mode !== "off" &&
        (!config.logChannelId ||
          !privateChannel(guild, config.logChannelId) ||
          raid.channels.includes(config.logChannelId) ||
          raid.channels.some((key) => !has(opt.channels, key)))
      )
        return invalid;
      if (
        raid.mode === "active" &&
        (raid.channels.some((key) => !canLock(guild, key, actor)) ||
          (raid.ageHours && !guild.members.me?.permissions.has(P.ModerateMembers)))
      )
        return invalid;
      draft.raid = raid;
      break;
    }
    case "events":
      if (!request.channel) delete draft.events;
      else {
        if (!has(opt.privateChannels, request.channel) || !request.groups.length) return invalid;
        draft.events = { ...draft.events, channel: request.channel, groups: request.groups };
      }
      break;
    case "logs": {
      if (!request.channel && draft.protection?.mode === "simulate") return invalid;
      if (request.channel && !has(opt.privateChannels, request.channel)) return invalid;
      if (
        draft.raid &&
        draft.raid.mode !== "off" &&
        (!request.channel || draft.raid.channels.includes(request.channel))
      )
        return invalid;
      const rows = await db
        .update(guildSettings)
        .set({ logChannelId: request.channel, revision: revision + 1, updatedAt: new Date() })
        .where(and(eq(guildSettings.guildId, id), eq(guildSettings.revision, revision)))
        .returning({ id: guildSettings.guildId });
      store.invalidate(id);
      return rows.length ? undefined : conflict;
    }
  }
  return (await store.save(id, revision, draft, banner)) ? undefined : conflict;
}
export async function dashboard(
  client: Client,
  db: DB,
  services: Services,
  actorId: string,
  guildId: string,
  input: unknown,
): Promise<Reply> {
  const parsed = action.safeParse(input);
  if (
    !parsed.success ||
    !snowflake.safeParse(actorId).success ||
    !snowflake.safeParse(guildId).success
  )
    return invalid;
  const guild = client.guilds.cache.get(guildId);
  if (!guild?.available) return denied;
  const actor = await guild.members.fetch({ user: actorId, force: true }).catch(() => undefined);
  if (!actor || !canAccess(actor, parsed.data.kind)) return denied;
  const { xp, automation, cards } = services;
  if (!xp || !automation || !cards) return invalid;
  let config = await automation.read(guildId, true);
  if (!config) return denied;
  if (parsed.data.kind !== "read") {
    const error = await change(db, services, actor, config, parsed.data);
    if (error) return error;
    config = await automation.read(guildId, true);
    if (!config) return denied;
  }
  const [member, history, top, card] = await Promise.all([
    xp.get(guildId, actorId),
    xp.history(guildId, actorId),
    xp.leaderboard(guildId, 0),
    cards.read(guildId, actorId),
  ]);
  const total = member?.total ?? 0,
    level = levelOf(total);
  const data: Snapshot = {
    server: { id: guild.id, name: guild.name, members: guild.memberCount },
    player: {
      id: actor.id,
      name: actor.displayName,
      total,
      level,
      base: threshold(level),
      next: threshold(level + 1),
      place: total ? await xp.rank(guildId, total) : 0,
    },
    personal: {
      language: { kind: "language", locale: currentPreferences().users.get(actorId) ?? null },
      card: {
        kind: "card",
        revision: card?.revision ?? 0,
        theme: card?.theme ?? "auto",
        accent: card?.accent ?? null,
      },
    },
    history: history.map(({ day, chat, voice }) => ({ day, chat, voice })),
    ranking: top.map(({ userId, total, place }) => ({
      id: userId,
      total,
      place,
      name: guild.members.cache.get(userId)?.displayName ?? userId,
    })),
  };
  if (actor.permissions.has(P.Administrator))
    data.admin = await adminData(db, guild, actor, config);
  return { ok: true, data };
}
