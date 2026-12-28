import { randomUUID } from "node:crypto";
import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { raidIncidents as incidents } from "./schema.ts";

export type RaidLock = { channel: string; previous: "allow" | "inherit" | "absent" };
export type Incident = typeof incidents.$inferSelect;
export type RaidStore = ReturnType<typeof raidStore>;
export function raidStore(db: PgDatabase<PgQueryResultHKT>) {
  const matches = (row: Incident) =>
    and(eq(incidents.guildId, row.guildId), eq(incidents.id, row.id));
  return {
    async get(guildId: string) {
      const [row] = await db.select().from(incidents).where(eq(incidents.guildId, guildId));
      return row;
    },
    async open(guildId: string, until: Date) {
      const [row] = await db
        .insert(incidents)
        .values({ guildId, id: randomUUID(), until, locks: [] })
        .onConflictDoNothing()
        .returning();
      return row;
    },
    async save(row: Incident) {
      const [saved] = await db
        .update(incidents)
        .set({ locks: row.locks, until: row.until, retryAt: row.retryAt })
        .where(matches(row))
        .returning({ id: incidents.id });
      return !!saved;
    },
    async close(row: Incident) {
      const [removed] = await db
        .delete(incidents)
        .where(matches(row))
        .returning({ id: incidents.id });
      return !!removed;
    },
    async due() {
      return db
        .select({ guildId: incidents.guildId, id: incidents.id })
        .from(incidents)
        .where(
          and(
            lte(incidents.until, sql`now()`),
            or(isNull(incidents.retryAt), lte(incidents.retryAt, sql`now()`)),
          ),
        );
    },
  };
}
