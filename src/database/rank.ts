import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { Style } from "../ui/rank-art.ts";
import { rankCards } from "./schema.ts";

export function rankStore(db: PgDatabase<PgQueryResultHKT>) {
  const match = (guildId: string, userId: string) =>
    and(eq(rankCards.guildId, guildId), eq(rankCards.userId, userId));
  return {
    async read(guildId: string, userId: string) {
      const [card] = await db.select().from(rankCards).where(match(guildId, userId));
      return card;
    },
    async save(guildId: string, userId: string, revision: number, style: Style) {
      const { theme, accent, background } = style;
      const values = { theme, accent, background, revision: revision + 1 };
      const columns = { revision: rankCards.revision };
      const rows =
        revision === 0
          ? await db
              .insert(rankCards)
              .values({ ...values, guildId, userId })
              .onConflictDoNothing()
              .returning(columns)
          : await db
              .update(rankCards)
              .set(values)
              .where(and(match(guildId, userId), eq(rankCards.revision, revision)))
              .returning(columns);
      return rows.length === 1;
    },
  };
}
