import { and, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { guildSettings } from "./schema.ts";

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
export type Automation = Partial<
  Record<RoleGroup, string[]> &
    Record<GreetingKind, Greeting> & { events: { channel: string; groups: EventGroup[] } }
>;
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
  return { read, save, banner };
}
export type AutomationStore = ReturnType<typeof automationStore>;
