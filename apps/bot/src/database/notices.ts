import { and, eq, lt, lte, isNull, like, notInArray, desc, sql, count } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  dashboardNotices as notices,
  dashboardReads as reads,
  guildSettings,
} from "@fernn/database/schema";
import { noticeItem, type Diagnostics, type Action, type Snapshot } from "@fernn/contract";
type DB = PgDatabase<PgQueryResultHKT>;
type Inbox = NonNullable<NonNullable<Snapshot["admin"]>["inbox"]>;
type Mark = Extract<Action, { kind: "notice" }>;
const expiry = sql`now()-interval '30 days'`;
export async function purgeNotices(db: DB) {
  await db.delete(notices).where(lt(notices.lastSeen, expiry));
}
export async function recordNotice(
  db: DB,
  guildId: string,
  code: "raidAlert" | "deliveryFailure",
  event: string,
) {
  await db
    .insert(notices)
    .values({
      guildId,
      section: code === "raidAlert" ? "raid" : "logs",
      code,
      key: code + ":" + event,
    })
    .onConflictDoNothing();
}
export async function reconcile(db: DB, guildId: string, revision: number, report: Diagnostics) {
  if (report.status === "unknown" || report.status === "offline") return;
  const active = and(
    eq(notices.guildId, guildId),
    like(notices.key, "check:%"),
    isNull(notices.resolvedAt),
  );
  const keys = report.issues.map(({ code, section }) => ({
    guildId,
    code,
    section,
    key: "check:" + section + ":" + code,
  }));
  if (
    !keys.length &&
    !(await db.select({ id: notices.id }).from(notices).where(active).limit(1)).length
  )
    return;
  // Serialize transitions on the configuration row. Never resolve issues against a stale revision.
  await db.transaction(async (tx) => {
    const [config] = await tx
      .select({ revision: guildSettings.revision })
      .from(guildSettings)
      .where(eq(guildSettings.guildId, guildId))
      .for("update");
    if (config?.revision !== revision) return;
    const stamp = new Date(report.checkedAt);
    await tx
      .update(notices)
      .set({ resolvedAt: stamp, lastSeen: stamp })
      .where(
        and(
          active,
          lte(notices.lastSeen, stamp),
          keys.length
            ? notInArray(
                notices.key,
                keys.map((k) => k.key),
              )
            : undefined,
        ),
      );
    if (keys.length)
      await tx
        .insert(notices)
        .values(keys.map((row) => ({ ...row, createdAt: stamp, lastSeen: stamp })))
        .onConflictDoUpdate({
          target: [notices.guildId, notices.key],
          targetWhere: isNull(notices.resolvedAt),
          set: { lastSeen: stamp },
          setWhere: lt(notices.lastSeen, stamp),
        });
  });
}
export async function markNotices(db: DB, guildId: string, actorId: string, action: Mark) {
  const [latest] = await db
    .select({ time: sql<string>`${notices.createdAt}::text` })
    .from(notices)
    .where(and(eq(notices.guildId, guildId), eq(notices.id, action.id)));
  if (!latest) return false;
  const query = db
    .select({
      noticeId: notices.id,
      actorId: sql<string>`${actorId}::text`.as("actor_id"),
      readAt: sql<Date>`now()`.as("read_at"),
    })
    .from(notices)
    .where(
      and(
        eq(notices.guildId, guildId),
        action.all
          ? sql`${notices.createdAt} <= ${latest.time}::timestamptz`
          : eq(notices.id, action.id),
      ),
    );
  await db.insert(reads).select(query).onConflictDoNothing();
  return true;
}
export async function inbox(db: DB, guildId: string, actorId: string, page = 0): Promise<Inbox> {
  const match = and(eq(reads.noticeId, notices.id), eq(reads.actorId, actorId));
  const here = and(eq(notices.guildId, guildId), sql`${notices.lastSeen}>=${expiry}`);
  const [rows, [total]] = await Promise.all([
    db
      .select({ item: notices, readAt: reads.readAt })
      .from(notices)
      .leftJoin(reads, match)
      .where(here)
      .orderBy(desc(notices.createdAt), desc(notices.id))
      .limit(11)
      .offset(page * 10),
    db
      .select({ n: count() })
      .from(notices)
      .leftJoin(reads, match)
      .where(and(here, isNull(reads.readAt))),
  ]);
  return {
    unread: total?.n ?? 0,
    more: rows.length > 10,
    items: rows.slice(0, 10).map(({ item, readAt }) =>
      noticeItem.parse({
        id: item.id,
        code: item.code,
        section: item.section,
        createdAt: item.createdAt.toISOString(),
        resolved: item.resolvedAt !== null,
        read: !!readAt,
      }),
    ),
  };
}
