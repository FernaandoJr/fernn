import type { LevelConfig } from "../discord/levels.ts";
import type { Progression } from "../discord/policy.ts";
import type { Protection } from "../discord/filters.ts";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { guildSettings, reactionGrants } from "./schema.ts";

export const eventGroups = ["messages", "membership", "identity", "structure", "voice"] as const;
export type EventGroup = (typeof eventGroups)[number];
export type GreetingKind = "welcome" | "farewell";
export type BannerWrite = { kind: GreetingKind; bytes: Buffer };
export const departureReasons = ["leave", "kick", "ban"] as const;
export type DepartureReason = (typeof departureReasons)[number];
export const defaultDepartures: readonly DepartureReason[] = ["leave"];
export type Greeting = {
  channel: string;
  text: string;
  image: string;
  reasons?: DepartureReason[];
};
export type RoleGroup = "humans" | "bots" | "selectable";
export type ReactionPost = {
  channel: string;
  message: string;
  managed: boolean;
  title: string;
  pairs: { emoji: string; role: string; seeded?: boolean }[];
};
export type Grant = typeof reactionGrants.$inferInsert;
export type RaidConfig = {
  mode: "off" | "simulate" | "active";
  joins: number;
  seconds: number;
  ageHours: number;
  minutes: number;
  channels: string[];
};
export type Automation = Partial<
  Record<RoleGroup, string[]> &
    Record<GreetingKind, Greeting> & {
      levels: LevelConfig;
      protection: Protection;
      progression: Progression;
      raid: RaidConfig;
      voice: string;
      reactions: ReactionPost[];
      events: {
        channel: string;
        groups: EventGroup[];
        destinations?: Partial<Record<EventGroup, string>>;
        retentionDays?: number;
      };
    }
>;
export function eventDestinations(config: Automation["events"]) {
  const dest: Partial<Record<EventGroup, string>> = {};
  if (config)
    for (const group of config.groups) {
      const id = config.destinations?.[group] ?? config.channel;
      if (id) dest[group] = id;
    }
  return dest;
}
export type Snapshot = { automation: Automation; revision: number; logChannelId: string | null };

export function automationStore(db: PgDatabase<PgQueryResultHKT>) {
  const cache = new Map<string, { expires: number; result: Promise<Snapshot | undefined> }>();
  async function read(guildId: string, fresh = false) {
    const previous = cache.get(guildId);
    if (!fresh && previous && previous.expires > Date.now()) return previous.result;
    const result = db
      .select({
        automation: guildSettings.automation,
        revision: guildSettings.revision,
        logChannelId: guildSettings.logChannelId,
      })
      .from(guildSettings)
      .where(eq(guildSettings.guildId, guildId))
      .then((rows) => rows[0]);
    cache.set(guildId, { expires: Date.now() + 60000, result });
    try {
      return await result;
    } catch (error) {
      if (cache.get(guildId)?.result === result) cache.delete(guildId);
      throw error;
    }
  }
  // Não incluir os arquivos no cache consultado a cada evento do servidor.
  async function banner(guildId: string, kind: GreetingKind, revision: number) {
    const column = kind === "welcome" ? guildSettings.welcomeBanner : guildSettings.farewellBanner;
    const [row] = await db
      .select({ bytes: column })
      .from(guildSettings)
      .where(and(eq(guildSettings.guildId, guildId), eq(guildSettings.revision, revision)));
    return row?.bytes;
  }
  async function save(
    guildId: string,
    revision: number,
    automation: Automation,
    upload?: BannerWrite,
  ) {
    function change(kind: GreetingKind) {
      if (!automation[kind]?.image.startsWith("attachment://")) return null;
      return upload?.kind === kind ? upload.bytes : undefined;
    }
    const welcomeBanner = change("welcome");
    const farewellBanner = change("farewell");
    const rows = await db
      .update(guildSettings)
      .set({
        automation,
        ...(welcomeBanner === undefined ? {} : { welcomeBanner }),
        ...(farewellBanner === undefined ? {} : { farewellBanner }),
        revision: revision + 1,
        updatedAt: sql`now()`,
      })
      .where(and(eq(guildSettings.guildId, guildId), eq(guildSettings.revision, revision)))
      .returning({ id: guildSettings.guildId });
    cache.delete(guildId);
    return rows.length === 1;
  }
  const grants = {
    async add(grant: Grant) {
      await db.insert(reactionGrants).values(grant).onConflictDoNothing();
    },
    async take(grant: Grant) {
      const rows = await db
        .delete(reactionGrants)
        .where(
          and(
            eq(reactionGrants.guildId, grant.guildId),
            eq(reactionGrants.messageId, grant.messageId),
            eq(reactionGrants.userId, grant.userId),
            eq(reactionGrants.roleId, grant.roleId),
          ),
        )
        .returning({ id: reactionGrants.roleId });
      return rows.length > 0;
    },
    async forget(guildId: string, userId: string, roles?: string[]) {
      await db
        .delete(reactionGrants)
        .where(
          and(
            eq(reactionGrants.guildId, guildId),
            eq(reactionGrants.userId, userId),
            roles ? inArray(reactionGrants.roleId, roles) : undefined,
          ),
        );
    },
    async clear(guildId: string, messageId: string) {
      await db
        .delete(reactionGrants)
        .where(and(eq(reactionGrants.guildId, guildId), eq(reactionGrants.messageId, messageId)));
    },
  };
  return {
    read,
    save,
    banner,
    grants,
    invalidate: (guildId: string) => {
      cache.delete(guildId);
    },
  };
}
export type AutomationStore = ReturnType<typeof automationStore>;
