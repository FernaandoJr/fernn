import { and, count, desc, eq, gt, gte, inArray, lt, lte, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { Snapshot } from "./automation.ts";
import { levelOf, type LevelConfig } from "../discord/levels.ts";
import {
  guildSettings,
  xpDaily,
  xpMembers as members,
  xpRoles as roles,
} from "@fernn/database/schema";

export type DailyXp = typeof xpDaily.$inferSelect;
export const pageSize = 10;
export const utcDay = (time = Date.now()) => Math.floor(time / 86400000);
export type LevelRole = typeof roles.$inferSelect;
export type Profile = typeof members.$inferSelect;
type Credit =
  { source: "chat" | "voice"; time: number } | { source: "set"; expected: number; total: number };

export function xpStore(db: PgDatabase<PgQueryResultHKT>) {
  const match = (guildId: string, userId: string) =>
    and(eq(members.guildId, guildId), eq(members.userId, userId));
  const current = (guildId: string, revision: number) =>
    and(eq(guildSettings.guildId, guildId), eq(guildSettings.revision, revision));
  async function get(guildId: string, userId: string) {
    return (await db.select().from(members).where(match(guildId, userId)))[0];
  }
  return {
    get,
    async configure(guildId: string, snapshot: Snapshot, levels: LevelConfig) {
      return db.transaction(async (tx) => {
        const [saved] = await tx
          .update(guildSettings)
          .set({
            automation: { ...snapshot.automation, levels },
            revision: snapshot.revision + 1,
            updatedAt: new Date(),
          })
          .where(current(guildId, snapshot.revision))
          .returning({ id: guildSettings.guildId });
        if (!saved) return false;
        await tx
          .update(members)
          .set({ syncAt: levels.enabled ? new Date() : null })
          .where(eq(members.guildId, guildId));
        return true;
      });
    },
    async rank(guildId: string, total: number) {
      const [row] = await db
        .select({ higher: count() })
        .from(members)
        .where(and(eq(members.guildId, guildId), gt(members.total, total)));
      return row!.higher + 1;
    },
    async leaderboard(guildId: string, page: number) {
      return db
        .select({
          userId: members.userId,
          total: members.total,
          place: sql<number>`rank() over (order by ${members.total} desc)`.mapWith(Number),
          size: sql<number>`count(*) over ()`.mapWith(Number),
        })
        .from(members)
        .where(and(eq(members.guildId, guildId), gt(members.total, 0)))
        .orderBy(desc(members.total), members.userId)
        .limit(pageSize)
        .offset(page * pageSize);
    },
    async history(guildId: string, userId: string, today = utcDay()) {
      return db
        .select()
        .from(xpDaily)
        .where(
          and(
            eq(xpDaily.guildId, guildId),
            eq(xpDaily.userId, userId),
            gte(xpDaily.day, today - 89),
            lte(xpDaily.day, today),
          ),
        )
        .orderBy(xpDaily.day);
    },
    async credit(guildId: string, userId: string, revision: number, credit: Credit) {
      return db.transaction(async (tx) => {
        const [settings] = await tx
          .select({ automation: guildSettings.automation })
          .from(guildSettings)
          .where(current(guildId, revision))
          .for("share");
        const config = settings?.automation.levels;
        if (!config?.enabled) return;
        await tx.insert(members).values({ guildId, userId }).onConflictDoNothing();
        const where = match(guildId, userId);
        const [row] = await tx.select().from(members).where(where).for("update");
        if (!row) return;
        const changes: Partial<Profile> = {};
        let total: number;
        if (credit.source === "set") {
          if (
            row.total !== credit.expected ||
            !Number.isSafeInteger(credit.total) ||
            credit.total < 0
          )
            return;
          total = credit.total;
        } else {
          const chat = credit.source === "chat";
          const field = chat ? "lastChat" : "lastVoice";
          const last = row[field];
          const time = credit.time;
          if (last && time - last.getTime() < (chat ? config.cooldown : 60) * 1000) return;
          const day = utcDay(time);
          if (day < row.day) return;
          const earned = row.day === day ? row.earned : 0;
          const amount = Math.min(chat ? config.message : config.voice, config.daily - earned);
          if (amount <= 0) return;
          changes[field] = new Date(time);
          changes.day = day;
          changes.earned = earned + amount;
          total = row.total + amount;
        }
        const delta = total - row.total;
        const advanced = levelOf(total) > levelOf(row.total);
        if (credit.source === "set" || advanced) changes.syncAt = new Date();
        if (delta) {
          const day = utcDay(credit.source === "set" ? Date.now() : credit.time);
          if (credit.source === "set" && day > row.day) {
            changes.day = day;
            changes.earned = 0;
          }
          const chat = credit.source === "chat" ? delta : 0;
          const voice = credit.source === "voice" ? delta : 0;
          const adjustment = credit.source === "set" ? delta : 0;
          await tx
            .insert(xpDaily)
            .values({ guildId, userId, day, chat, voice, adjustment, total })
            .onConflictDoUpdate({
              target: [xpDaily.guildId, xpDaily.userId, xpDaily.day],
              set: {
                chat: sql`${xpDaily.chat} + ${chat}`,
                voice: sql`${xpDaily.voice} + ${voice}`,
                adjustment: sql`${xpDaily.adjustment} + ${adjustment}`,
                total,
              },
            });
          if (day > row.day)
            await tx
              .delete(xpDaily)
              .where(
                and(
                  eq(xpDaily.guildId, guildId),
                  eq(xpDaily.userId, userId),
                  lt(xpDaily.day, day - 89),
                ),
              );
        }
        const [updated] = await tx
          .update(members)
          .set({ ...changes, total })
          .where(where)
          .returning();
        if (updated) return { ...updated, levelUp: advanced && credit.source !== "set" };
      });
    },
    async list(guildId: string) {
      return db.select().from(roles).where(eq(roles.guildId, guildId)).orderBy(roles.level);
    },
    async remember(row: LevelRole) {
      await db
        .insert(roles)
        .values(row)
        .onConflictDoUpdate({
          target: [roles.guildId, roles.level],
          set: { roleId: row.roleId, name: row.name, color: row.color },
        });
    },
    async forget(guildId: string, roleId: string) {
      const deleted = await db
        .delete(roles)
        .where(and(eq(roles.guildId, guildId), eq(roles.roleId, roleId)))
        .returning();
      if (deleted.length)
        await db
          .update(members)
          .set({ syncAt: new Date() })
          .where(
            and(
              eq(members.guildId, guildId),
              sql`${members.grants} @> ${JSON.stringify([roleId])}::jsonb`,
            ),
          );
    },
    async due(guildIds: string[]) {
      if (!guildIds.length) return [];
      return db
        .select({ guildId: members.guildId, userId: members.userId })
        .from(members)
        .where(and(inArray(members.guildId, guildIds), lte(members.syncAt, new Date())))
        .orderBy(members.syncAt)
        .limit(15);
    },
    async queue(guildId: string, userId: string) {
      await db.update(members).set({ syncAt: new Date() }).where(match(guildId, userId));
    },
    async grants(row: Profile, ids: string[]) {
      await db.update(members).set({ grants: ids }).where(match(row.guildId, row.userId));
    },
    async finish(row: Profile, retry: boolean) {
      if (!row.syncAt) return;
      await db
        .update(members)
        .set({ syncAt: retry ? new Date(Date.now() + 300000) : null })
        .where(
          and(
            match(row.guildId, row.userId),
            eq(members.syncAt, row.syncAt),
            eq(members.total, row.total),
          ),
        );
    },
  };
}
export type XpStore = ReturnType<typeof xpStore>;
