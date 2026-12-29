import { and, desc, eq, gt, or, isNull, lte, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { cases, guildSettings } from "@fernn/database/schema";

export type Case = typeof cases.$inferSelect;
type WebFields = "operationId" | "requestedMinutes" | "notificationFailed";
export type RecordAction = Omit<
  Case,
  WebFields | "createdAt" | "status" | "reversedBy" | "expiresAt"
> &
  Partial<Pick<Case, WebFields>> & {
    expiresAt?: Date | null;
  };
export type ActionName = Case["action"];
export const pageSize = 4;

export function moderationStore(db: PgDatabase<PgQueryResultHKT>) {
  function active(guildId: string, targetId: string, action: ActionName) {
    return and(
      eq(cases.guildId, guildId),
      eq(cases.targetId, targetId),
      eq(cases.action, action),
      eq(cases.status, "done"),
      isNull(cases.reversedBy),
      action === "warn" ? or(isNull(cases.expiresAt), gt(cases.expiresAt, sql`now()`)) : undefined,
    );
  }
  async function history(
    guildId: string,
    targetId: string | null,
    page: number,
    warnings: boolean,
  ) {
    const where =
      warnings && targetId
        ? active(guildId, targetId, "warn")
        : and(eq(cases.guildId, guildId), targetId ? eq(cases.targetId, targetId) : undefined);
    return db
      .select()
      .from(cases)
      .where(where)
      .orderBy(desc(cases.createdAt), desc(cases.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
  }
  async function locked(guildId: string, targetId: string) {
    const [row] = await db
      .select()
      .from(cases)
      .where(active(guildId, targetId, "lock"))
      .limit(1);
    return row;
  }
  async function begin(entry: RecordAction) {
    const inserted = await db
      .insert(cases)
      .values(entry)
      .onConflictDoNothing()
      .returning({ id: cases.id });
    return inserted.length === 1;
  }
  async function finish(
    entry: RecordAction,
    status: Exclude<Case["status"], "pending">,
    cutoff: Date,
  ) {
    return db.transaction(async (tx) => {
      const { guildId, targetId, id, action } = entry;
      let detail = entry.detail;
      if (status === "done") {
        const previous =
          action === "clearwarnings"
            ? "warn"
            : action === "unban"
              ? "ban"
              : action === "unlock"
                ? "lock"
                : action === "untimeout" || action === "timeout"
                  ? "timeout"
                  : null;
        if (previous) {
          const changed = await tx
            .update(cases)
            .set({ reversedBy: id })
            .where(
              and(
                active(guildId, targetId, previous),
                action === "clearwarnings" ? lte(cases.createdAt, cutoff) : undefined,
                action === "clearwarnings" && detail ? eq(cases.id, detail) : undefined,
              ),
            )
            .returning({ id: cases.id });
          if (action === "clearwarnings") detail = String(changed.length);
        }
      }
      const [row] = await tx
        .update(cases)
        .set({ status, detail })
        .where(and(eq(cases.id, id), eq(cases.guildId, guildId), eq(cases.status, "pending")))
        .returning();
      if (!row) throw new Error("moderation.case_conflict");
      return row;
    });
  }
  async function logChannel(guildId: string) {
    const [settings] = await db
      .select({ channel: guildSettings.logChannelId })
      .from(guildSettings)
      .where(eq(guildSettings.guildId, guildId));
    return settings?.channel ?? null;
  }
  async function setLogChannel(guildId: string, logChannelId: string | null) {
    const rows = await db
      .update(guildSettings)
      .set({ logChannelId, revision: sql`${guildSettings.revision}+1`, updatedAt: new Date() })
      .where(eq(guildSettings.guildId, guildId))
      .returning({ id: guildSettings.guildId });
    return rows.length === 1;
  }
  return { history, locked, begin, finish, logChannel, setLogChannel };
}
export type ModerationStore = ReturnType<typeof moderationStore>;
