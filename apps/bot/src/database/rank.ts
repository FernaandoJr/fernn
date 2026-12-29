import { and, eq } from "drizzle-orm";
import type { Style } from "../ui/rank-art.ts";
import { rankCards } from "@fernn/database/schema";
import {
  type Asset,
  type MediaStore,
  type Database,
  scopeOf,
  requireMedia,
  pin,
} from "../media/store.ts";

export function rankStore(db: Database, media?: MediaStore) {
  const match = (guildId: string, userId: string) =>
    and(eq(rankCards.guildId, guildId), eq(rankCards.userId, userId));
  async function metadata(guildId: string, userId: string) {
    const [card] = await db.select().from(rankCards).where(match(guildId, userId));
    return card;
  }
  async function commit(
    guildId: string,
    userId: string,
    revision: number,
    style: Omit<Style, "background">,
    asset: Asset | null | undefined,
  ) {
    if (asset && (asset.guildId !== guildId || asset.scope !== scopeOf(userId)))
      throw Error("invalid rank scope");
    return db.transaction(async (tx) => {
      if (asset) await pin(tx, asset);
      const values = {
        theme: style.theme,
        accent: style.accent,
        backgroundAssetId: asset === null ? null : asset?.id,
        revision: revision + 1,
      };
      const columns = { revision: rankCards.revision };
      const rows =
        revision === 0
          ? await tx
              .insert(rankCards)
              .values({ ...values, guildId, userId })
              .onConflictDoNothing()
              .returning(columns)
          : await tx
              .update(rankCards)
              .set(values)
              .where(and(match(guildId, userId), eq(rankCards.revision, revision)))
              .returning(columns);
      return rows.length === 1;
    });
  }
  return {
    metadata,
    commit,
    async read(guildId: string, userId: string) {
      const current = await metadata(guildId, userId);
      if (!current) return;
      const { backgroundAssetId, ...card } = current;
      const background = backgroundAssetId
        ? await requireMedia(media).read(guildId, scopeOf(userId), backgroundAssetId)
        : null;
      return { ...card, background };
    },
    async save(guildId: string, userId: string, revision: number, style: Style) {
      const asset = style.background
        ? await requireMedia(media).put(guildId, scopeOf(userId), style.background)
        : null;
      return commit(guildId, userId, revision, style, asset);
    },
  };
}
