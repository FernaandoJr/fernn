import { and, eq, or, desc, gte, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { auditEvents as events, guildSettings } from "@fernn/database/schema";

export const retentionOptions = [7, 30, 90, 180, 365];
export const defaultRetention = 30;
export type LogEntry = typeof events.$inferSelect;
export type Filters = { user: string | null; action: string | null; days: number; page: number };
export const auditPageSize = 4;
export const expires = sql`${events.createdAt} < now() - make_interval(days => coalesce((select cast(${guildSettings.automation}->'events'->>'retentionDays' as integer) from ${guildSettings} where ${guildSettings.guildId}=${events.guildId}),${defaultRetention}::integer))`;

export function auditStore(db: PgDatabase<PgQueryResultHKT>) {
  return {
    async insert(row: LogEntry) {
      const saved = await db
        .insert(events)
        .values(row)
        .onConflictDoNothing()
        .returning({ id: events.id });
      return saved.length === 1;
    },
    async search(guildId: string, { user, action, days, page }: Filters) {
      return await db
        .select()
        .from(events)
        .where(
          and(
            eq(events.guildId, guildId),
            user ? or(eq(events.actorId, user), eq(events.targetId, user)) : undefined,
            action ? eq(events.action, action) : undefined,
            gte(events.createdAt, new Date(Date.now() - days * 86400000)),
            sql`not (${expires})`,
          ),
        )
        .orderBy(desc(events.createdAt), desc(events.id))
        .limit(auditPageSize + 1)
        .offset((page - 1) * auditPageSize);
    },
    async purge(guildId?: string) {
      await db
        .delete(events)
        .where(and(guildId ? eq(events.guildId, guildId) : undefined, expires));
    },
  };
}
