import { and, eq, isNull, isNotNull, notInArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { locales } from "@fernn/contract";
import { guilds, guildSettings, userSettings } from "./schema.ts";

type Language = (typeof locales)[number];
export function repository(db: PgDatabase<PgQueryResultHKT>) {
  async function synchronize(ids: readonly string[]) {
    const current = [...new Set(ids)];
    await db.transaction(async (tx) => {
      if (current.length) {
        await tx
          .insert(guilds)
          .values(current.map((id) => ({ id })))
          .onConflictDoUpdate({
            target: guilds.id,
            set: { leftAt: null, joinedAt: sql`now()` },
            setWhere: isNotNull(guilds.leftAt),
          });
        await tx
          .insert(guildSettings)
          .values(current.map((guildId) => ({ guildId })))
          .onConflictDoNothing();
      }
      await tx
        .update(guilds)
        .set({ leftAt: sql`now()` })
        .where(
          and(isNull(guilds.leftAt), current.length ? notInArray(guilds.id, current) : undefined),
        );
    });
  }
  async function setGuildLanguage(id: string, language: Language | null) {
    const changed = await db
      .update(guildSettings)
      .set({ language, updatedAt: sql`now()` })
      .where(eq(guildSettings.guildId, id))
      .returning({ id: guildSettings.guildId });
    return changed.length === 1;
  }
  async function setUserLanguage(userId: string, language: Language | null) {
    if (language === null) {
      await db.delete(userSettings).where(eq(userSettings.userId, userId));
      return;
    }
    await db
      .insert(userSettings)
      .values({ userId, language })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { language, updatedAt: sql`now()` },
      });
  }
  async function preferences() {
    const [users, servers] = await Promise.all([
      db.select({ id: userSettings.userId, language: userSettings.language }).from(userSettings),
      db
        .select({ id: guildSettings.guildId, language: guildSettings.language })
        .from(guildSettings)
        .innerJoin(guilds, eq(guilds.id, guildSettings.guildId))
        .where(and(isNull(guilds.leftAt), isNotNull(guildSettings.language))),
    ]);
    return {
      users: new Map(users.map((row) => [row.id, row.language])),
      guilds: new Map(servers.map((row) => [row.id, row.language])),
    };
  }
  return { synchronize, setGuildLanguage, setUserLanguage, preferences };
}
export type Repository = ReturnType<typeof repository>;
