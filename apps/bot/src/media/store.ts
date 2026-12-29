import { and, eq, sql, lt, gt, or } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  mediaAssets as assets,
  mediaUploads as uploads,
  guildSettings,
  rankCards,
  iconFiles,
} from "@fernn/database/schema";
import { type BlobStore, mediaPrefix, stagingPrefix } from "./blob.ts";
import { digest, imageCache } from "./cache.ts";
import { inspect } from "./images.ts";
import { failure, type Log } from "../log.ts";

export type Database = PgDatabase<PgQueryResultHKT>;
export type Asset = typeof assets.$inferSelect;
export type MediaStore = ReturnType<typeof mediaStore>;
export const scopeOf = (user?: string) => (user ? "rank:" + user : "guild");

export async function pin(tx: Database, asset: Asset) {
  const [held] = await tx
    .select({ id: assets.id })
    .from(assets)
    .where(and(eq(assets.id, asset.id), eq(assets.state, "ready")))
    .for("update");
  if (!held) throw Error("asset no longer available");
  return held.id;
}

const unused = sql`
 NOT EXISTS(SELECT 1 FROM ${guildSettings} WHERE welcome_asset_id=${assets.id} OR farewell_asset_id=${assets.id})
 AND NOT EXISTS(SELECT 1 FROM ${rankCards} WHERE background_asset_id=${assets.id})
 AND NOT EXISTS(SELECT 1 FROM ${iconFiles} WHERE asset_id=${assets.id})
 AND NOT EXISTS(SELECT 1 FROM ${uploads} WHERE asset_id=${assets.id})`;

export function mediaStore(db: Database, blob: BlobStore, log: Log) {
  const cache = imageCache();
  async function verify(asset: Asset) {
    const bytes = await blob.load(asset.objectId, asset.size);
    if (bytes.length !== asset.size || digest(bytes) !== asset.sha256)
      throw Error("media integrity");
    return bytes;
  }
  async function load(asset: Asset) {
    return cache.get(asset.objectId, () => verify(asset));
  }
  async function find(guild: string, scope: string, id: string) {
    const [asset] = await db
      .select()
      .from(assets)
      .where(
        and(
          eq(assets.guildId, guild),
          eq(assets.scope, scope),
          eq(assets.id, id),
          eq(assets.state, "ready"),
        ),
      );
    if (!asset) throw Error("unknown asset");
    return asset;
  }
  async function read(guild: string, scope: string, id: string) {
    try {
      return await load(await find(guild, scope, id));
    } catch (err) {
      log("media.read_failed", failure(err));
      throw err;
    }
  }
  // Share uploads inside the process. The unique index handles races across processes.
  const writing = new Map<string, Promise<Asset>>();
  function put(guildId: string, scope: string, bytes: Buffer) {
    const sha256 = digest(bytes);
    const key = [guildId, scope, sha256].join("/");
    const active = writing.get(key);
    if (active) return active;
    const task = persist(guildId, scope, bytes, sha256).finally(() => writing.delete(key));
    writing.set(key, task);
    return task;
  }
  async function persist(guildId: string, scope: string, bytes: Buffer, sha256: string) {
    if (scope.startsWith("rank:") && bytes.length > 1048576) throw Error("rank image size");
    const lookup = () =>
      db
        .select()
        .from(assets)
        .where(
          and(
            eq(assets.guildId, guildId),
            eq(assets.scope, scope),
            eq(assets.sha256, sha256),
            eq(assets.state, "ready"),
          ),
        );
    const [existing] = await lookup();
    if (existing) {
      await load(existing);
      return existing;
    }
    const { extension, ...meta } = await inspect(bytes);
    const objectId = await blob.put(bytes, extension, sha256);
    const downloaded = await blob.load(objectId, bytes.length);
    if (!downloaded.equals(bytes)) throw Error("media integrity");
    // An upload that lost the uniqueness race is reclaimed by prefix reconciliation.
    const [saved] = await db
      .insert(assets)
      .values({ guildId, scope, objectId, sha256, ...meta })
      .onConflictDoNothing()
      .returning();
    if (saved) return saved;
    const [winner] = await lookup();
    if (!winner) throw Error("media conflict");
    await load(winner);
    return winner;
  }
  async function collect() {
    await db.delete(uploads).where(lt(uploads.expiresAt, new Date()));
    const stale = await db
      .select({ id: assets.id })
      .from(assets)
      .where(
        and(
          unused,
          or(eq(assets.state, "deleting"), lt(assets.createdAt, new Date(Date.now() - 3600_000))),
        ),
      )
      .limit(50);
    for (const { id } of stale) {
      try {
        const claimed = await db.transaction(async (tx) => {
          // A new reference locks this same row. Check references again after acquiring it.
          await tx.select({ id: assets.id }).from(assets).where(eq(assets.id, id)).for("update");
          const [row] = await tx
            .update(assets)
            .set({ state: "deleting" })
            .where(and(eq(assets.id, id), unused))
            .returning();
          return row;
        });
        if (!claimed) continue;
        await blob.remove(claimed.objectId);
        cache.forget(claimed.objectId);
        await db.delete(assets).where(and(eq(assets.id, id), eq(assets.state, "deleting"), unused));
      } catch (err) {
        log("media.delete_failed", failure(err));
      }
    }
    // Reconcile only our two private prefixes, never the rest of the account.
    for (const prefix of [stagingPrefix, mediaPrefix]) {
      const before = Date.now() - (prefix === stagingPrefix ? 15 * 60_000 : 24 * 3600_000);
      for await (const object of blob.list(prefix)) {
        if (!object.private || !(Date.parse(object.created_at) < before)) continue;
        const [row] = await db
          .select({ id: assets.id })
          .from(assets)
          .where(eq(assets.objectId, object.id));
        if (!row) await blob.remove(object.id);
      }
    }
    const [jobs] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(uploads)
      .where(gt(uploads.expiresAt, new Date()));
    log("media.usage", {
      ...(await blob.usage()),
      ...cache.stats(),
      pending: jobs?.count ?? 0,
      stale: stale.length,
    });
  }
  return { put, read, find, verify, collect, blob, db, log };
}
export function requireMedia(store?: MediaStore) {
  if (!store) throw Error("media service unavailable");
  return store;
}
