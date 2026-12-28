import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { iconRotations as rotations, iconFiles as files } from "./schema.ts";

export const maxIcons = 12;
export const intervals = [1, 3, 6, 12, 24, 48, 168];
export type IconFormat = "png" | "gif";
export type Icon = { id: string; name: string; format: IconFormat };
export type IconState = {
  items: Icon[];
  current: string | null;
  remaining: string[];
  random: boolean;
  hours: number;
  original: IconFormat | "none" | null;
  failed: boolean;
};
export type Rotation = typeof rotations.$inferSelect;
export type IconStore = ReturnType<typeof iconStore>;
export function emptyRotation(guildId: string): Rotation {
  return {
    guildId,
    revision: 0,
    dueAt: null,
    lockedUntil: null,
    state: {
      items: [],
      current: null,
      remaining: [],
      random: false,
      hours: 24,
      original: null,
      failed: false,
    },
  };
}
type FileChange = { id: string; bytes: Buffer | null };
const unlocked = or(isNull(rotations.lockedUntil), lte(rotations.lockedUntil, sql`now()`));

export function iconStore(db: PgDatabase<PgQueryResultHKT>) {
  async function read(guildId: string) {
    const [row] = await db.select().from(rotations).where(eq(rotations.guildId, guildId));
    return row ?? emptyRotation(guildId);
  }
  async function file(guildId: string, id: string) {
    const [row] = await db
      .select({ bytes: files.bytes })
      .from(files)
      .where(and(eq(files.guildId, guildId), eq(files.id, id)));
    return row?.bytes;
  }
  // Gravar metadados e arquivo juntos. A revisão impede dois painéis ou processos de aplicar a mesma troca.
  async function write(
    previous: Rotation,
    state: IconState,
    dueAt: Date | null,
    change?: FileChange,
    step: "save" | "claim" | "finish" = "save",
  ) {
    const { guildId, revision } = previous;
    const row = {
      guildId,
      revision: revision + 1,
      state,
      dueAt,
      lockedUntil: step === "claim" ? new Date(Date.now() + 300000) : null,
    };
    return db.transaction(async (tx) => {
      const [saved] =
        revision === 0
          ? await tx.insert(rotations).values(row).onConflictDoNothing().returning()
          : await tx
              .update(rotations)
              .set(row)
              .where(
                and(
                  eq(rotations.guildId, guildId),
                  eq(rotations.revision, revision),
                  step === "finish" ? undefined : unlocked,
                ),
              )
              .returning();
      if (!saved) return;
      if (change) {
        if (change.bytes)
          await tx.insert(files).values({ guildId, id: change.id, bytes: change.bytes });
        else await tx.delete(files).where(and(eq(files.guildId, guildId), eq(files.id, change.id)));
      }
      return saved;
    });
  }
  async function due() {
    return db
      .select()
      .from(rotations)
      .where(and(lte(rotations.dueAt, sql`now()`), unlocked))
      .orderBy(rotations.dueAt);
  }
  return { read, file, write, due };
}
