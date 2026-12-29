import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { expires } from "./audit.ts";
import { auditEvents, cases, guildSettings, strikes } from "@fernn/database/schema";

type Strike = typeof strikes.$inferInsert;
const valid = (guildId: string, now: Date) =>
  and(
    eq(strikes.guildId, guildId),
    gt(strikes.expiresAt, now),
    // Revogar uma advertência automática também retira a infração da progressão.
    or(isNull(cases.reversedBy), ne(cases.action, "warn")),
  );
export function strikeStore(db: PgDatabase<PgQueryResultHKT>) {
  return {
    async reserve(entry: Strike, revision: number) {
      return db.transaction(async (tx) => {
        // Uma transação curta por servidor. Nenhuma chamada ao Discord dentro do bloqueio.
        const { guildId, targetId, simulated, createdAt } = entry;
        const [settings] = await tx
          .select({ revision: guildSettings.revision })
          .from(guildSettings)
          .where(eq(guildSettings.guildId, guildId))
          .for("update");
        if (settings?.revision !== revision) return;
        const same = and(
          eq(strikes.guildId, guildId),
          eq(strikes.targetId, targetId),
          eq(strikes.simulated, simulated),
        );
        const [recent] = await tx
          .select({ id: strikes.id })
          .from(strikes)
          .where(and(same, gt(strikes.createdAt, new Date(createdAt.getTime() - 60000))))
          .orderBy(desc(strikes.createdAt))
          .limit(1);
        if (recent) return;
        const [row] = await tx
          .insert(strikes)
          .values(entry)
          .onConflictDoNothing()
          .returning({ id: strikes.id });
        if (!row) return;
        const [result] = await tx
          .select({ total: count() })
          .from(strikes)
          .leftJoin(cases, eq(cases.id, strikes.id))
          .where(and(same, valid(guildId, createdAt)));
        return result!.total;
      });
    },
    async stats(guildId: string, days: number) {
      const now = new Date();
      const since = new Date(now.getTime() - days * 86400000);
      const events = await db
        .select({ action: auditEvents.action, total: count() })
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.guildId, guildId),
            gte(auditEvents.createdAt, since),
            inArray(auditEvents.action, ["automod", "young", "raid"]),
            sql`not (${expires})`,
          ),
        )
        .groupBy(auditEvents.action);
      const active = await db
        .select({
          simulated: strikes.simulated,
          total: count(),
          members: countDistinct(strikes.targetId),
        })
        .from(strikes)
        .leftJoin(cases, eq(cases.id, strikes.id))
        .where(valid(guildId, now))
        .groupBy(strikes.simulated);
      const actions = await db
        .select({ action: cases.action, total: count() })
        .from(cases)
        .where(
          and(
            eq(cases.guildId, guildId),
            gte(cases.createdAt, since),
            eq(cases.detail, "automod"),
            eq(cases.status, "done"),
          ),
        )
        .groupBy(cases.action);
      return { events, active, actions };
    },
    async purge() {
      await db.delete(strikes).where(lte(strikes.expiresAt, sql`now()`));
    },
  };
}
