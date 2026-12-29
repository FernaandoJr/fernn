import { and, eq, sql, isNotNull, type SQL } from "drizzle-orm";
import {
  guildSettings as gs,
  iconFiles as icons,
  iconRotations as rotations,
  rankCards as cards,
} from "@fernn/database/schema";
import { scopeOf, pin, type Database, type MediaStore, type Asset } from "./store.ts";
import { digest } from "./cache.ts";
import { inspect } from "./images.ts";

// Can also run after the binary columns have been dropped. Bypass the cache.
export async function verifyLinks(media: MediaStore) {
  const { db } = media;
  const seen = new Set<string>();
  let references = 0,
    bytes = 0;
  async function check(guild: string, scope: string, id: string | null) {
    if (!id) throw Error("missing reference");
    const asset = await media.find(guild, scope, id);
    references++;
    if (seen.has(id)) return;
    const info = await inspect(await media.verify(asset));
    if (
      info.mime !== asset.mime ||
      info.frames !== asset.frames ||
      info.width !== asset.width ||
      info.height !== asset.height
    )
      throw Error("incorrect media metadata");
    bytes += info.size;
    seen.add(id);
  }
  for (const row of await db
    .select({
      guild: gs.guildId,
      config: gs.automation,
      welcome: gs.welcomeAssetId,
      farewell: gs.farewellAssetId,
    })
    .from(gs)) {
    for (const kind of ["welcome", "farewell"] as const) {
      if (row.config[kind]?.image.startsWith("attachment://"))
        await check(row.guild, scopeOf(), row[kind]);
      else if (row[kind]) throw Error("unexpected banner");
    }
  }
  for (const row of await db.select().from(cards).where(isNotNull(cards.backgroundAssetId)))
    await check(row.guildId, scopeOf(row.userId), row.backgroundAssetId);
  for (const row of await db.select().from(icons)) await check(row.guildId, scopeOf(), row.assetId);
  return { references, unique: seen.size, bytes };
}

type Transfer = {
  key: "welcome" | "farewell" | "icon" | "card";
  guild: string;
  scope: string;
  bytes: Buffer;
  linked: string | null;
  apply: (tx: Database, asset: Asset, clean: boolean) => Promise<void>;
};

const old = (column: SQL) => sql<Uint8Array>`${column}`;
const same = (column: SQL, asset: Asset) => sql`encode(sha256(${column}), 'hex')=${asset.sha256}`;
function ensure(updated: unknown[]) {
  if (updated.length !== 1) throw Error("media changed during migration");
}

// Only run against the expanded schema, before 0015. No legacy columns in the runtime schema.
async function inventory(db: Database) {
  const files: Transfer[] = [];
  for (const key of ["welcome", "farewell"] as const) {
    const column = key === "welcome" ? sql`welcome_banner` : sql`farewell_banner`;
    const ref = key === "welcome" ? gs.welcomeAssetId : gs.farewellAssetId;
    const rows = await db
      .select({
        guild: gs.guildId,
        rev: gs.revision,
        bytes: old(column),
        linked: ref,
        config: gs.automation,
      })
      .from(gs)
      .where(isNotNull(column));
    for (const row of rows) {
      if (!row.config[key]?.image.startsWith("attachment://"))
        throw Error("unlinked legacy greeting");
      files.push({
        guild: row.guild,
        scope: scopeOf(),
        key,
        bytes: Buffer.from(row.bytes),
        linked: row.linked,
        async apply(tx, asset, clean) {
          const updated = await tx.execute(
            sql`UPDATE guild_settings SET ${sql.identifier(ref.name)}=${asset.id}, ${column}=${clean ? sql`NULL` : column} WHERE guild_id=${row.guild} AND automation_revision=${row.rev} AND ${same(column, asset)} AND ${sql.identifier(ref.name)} IS NOT DISTINCT FROM ${row.linked}::uuid RETURNING guild_id`,
          );
          ensure((updated as { rows: unknown[] }).rows);
        },
      });
    }
  }
  const rank = sql`background`;
  for (const r of await db
    .select({
      guild: cards.guildId,
      user: cards.userId,
      rev: cards.revision,
      bytes: old(rank),
      linked: cards.backgroundAssetId,
    })
    .from(cards)
    .where(isNotNull(rank))) {
    files.push({
      guild: r.guild,
      scope: scopeOf(r.user),
      key: "card",
      bytes: Buffer.from(r.bytes),
      linked: r.linked,
      async apply(tx, asset, clean) {
        const updated = await tx.execute(
          sql`UPDATE rank_cards SET background_asset_id=${asset.id},background=${clean ? sql`NULL` : rank} WHERE guild_id=${r.guild} AND user_id=${r.user} AND revision=${r.rev} AND ${same(rank, asset)} AND background_asset_id IS NOT DISTINCT FROM ${r.linked}::uuid RETURNING guild_id`,
        );
        ensure((updated as { rows: unknown[] }).rows);
      },
    });
  }
  const bytes = sql`bytes`;
  const rows = await db
    .select({
      guild: icons.guildId,
      id: icons.id,
      rev: rotations.revision,
      bytes: old(bytes),
      linked: icons.assetId,
    })
    .from(icons)
    .innerJoin(rotations, eq(rotations.guildId, icons.guildId))
    .where(isNotNull(bytes));
  for (const r of rows) {
    files.push({
      guild: r.guild,
      scope: scopeOf(),
      key: "icon",
      bytes: Buffer.from(r.bytes),
      linked: r.linked,
      async apply(tx, asset, clean) {
        const locked = await tx
          .select({ id: rotations.guildId })
          .from(rotations)
          .where(and(eq(rotations.guildId, r.guild), eq(rotations.revision, r.rev)))
          .for("update");
        ensure(locked);
        const updated = await tx.execute(
          sql`UPDATE icon_files SET asset_id=${asset.id},bytes=${clean ? sql`NULL` : bytes} WHERE guild_id=${r.guild} AND id=${r.id} AND ${same(bytes, asset)} AND asset_id IS NOT DISTINCT FROM ${r.linked}::uuid RETURNING guild_id`,
        );
        ensure((updated as { rows: unknown[] }).rows);
      },
    });
  }
  return files;
}

export async function transfer(db: Database, mode: "plan" | "copy" | "clear", media?: MediaStore) {
  const files = await inventory(db);
  const checked = new Map<string, Asset>();
  const refs: {
    kind: Transfer["key"];
    size: number;
    frames: number;
    width: number;
    height: number;
    linked: boolean;
    key: string;
    file: Transfer;
  }[] = [];
  for (const file of files) {
    const meta = await inspect(file.bytes);
    const key = [file.guild, file.scope, digest(file.bytes)].join("/");
    refs.push({
      kind: file.key,
      size: meta.size,
      frames: meta.frames,
      width: meta.width,
      height: meta.height,
      linked: !!file.linked,
      key,
      file,
    });
    if (mode === "plan") continue;
    if (!media) throw Error("missing Blob configuration");
    if (mode === "clear" && !file.linked) throw Error("unverified media");
    let asset = checked.get(key);
    if (!asset) {
      asset = file.linked
        ? await media.find(file.guild, file.scope, file.linked)
        : await media.put(file.guild, file.scope, file.bytes);
      const download = await media.verify(asset);
      if (
        !download.equals(file.bytes) ||
        asset.frames !== meta.frames ||
        asset.width !== meta.width ||
        asset.height !== meta.height
      )
        throw Error("media mismatch");
      checked.set(key, asset);
    }
    if (file.linked && file.linked !== asset.id) throw Error("mismatched link");
  }
  if (mode !== "plan")
    await db.transaction(async (tx) => {
      for (const { file, key } of refs) {
        const asset = checked.get(key)!;
        await pin(tx, asset);
        await file.apply(tx, asset, mode === "clear");
      }
    });
  return {
    unique: new Set(refs.map((r) => r.key)).size,
    items: refs.map(({ kind, size, width, height, frames, linked }) => ({
      kind,
      size,
      width,
      height,
      frames,
      linked,
    })),
  };
}
