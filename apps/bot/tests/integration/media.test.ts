import { migrationsFolder } from "@fernn/database/migrations";
import { randomBytes, randomUUID } from "node:crypto";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq, sql } from "drizzle-orm";
import { it, expect, vi } from "vitest";
import { compactDecrypt, generateKeyPair, exportSPKI } from "jose";
import { Collection, type Client } from "discord.js";
import sharp from "sharp";
import { z } from "zod";
import { action, type MediaRequest } from "@fernn/contract";
import { fakeMedia, fixtureImage } from "../media-fixture.ts";
import { fixture, admin, none, guildId, actorId, channelId, other } from "./automation-fixture.ts";
import { automationStore } from "../../src/database/automation.ts";
import { rankStore } from "../../src/database/rank.ts";
import { xpStore } from "../../src/database/xp.ts";
import { iconStore } from "../../src/database/icons.ts";
import { guildSettings, mediaAssets, mediaUploads } from "@fernn/database/schema";
import { repository } from "@fernn/database/repository";
import { dashboard } from "../../src/database/dashboard.ts";
import { mediaBridge, resolveUpload } from "../../src/media/bridge.ts";
import { stagingPrefix, mediaPrefix } from "../../src/media/blob.ts";
import { transfer, verifyLinks } from "../../src/media/transfer.ts";
import { webImage } from "../../src/media/images.ts";
import { mediaStore } from "../../src/media/store.ts";

const migrations = { migrationsFolder };
async function animated() {
  return sharp(randomBytes(64 * 128 * 3), {
    raw: { width: 64, height: 128, pageHeight: 64, channels: 3 },
  })
    .gif()
    .toBuffer();
}

it("keeps both GIF frames in greetings and uses only the first frame for rank backgrounds", async () => {
  const gif = await animated();
  expect((await sharp(gif, { animated: true }).metadata()).pages).toBe(2);
  expect(await webImage(gif, false)).toEqual(gif);
  const first = await sharp(gif, { pages: 1 }).png().toBuffer();
  const card = await webImage(gif, true);
  expect(card).toBeDefined();
  expect(card).toEqual(await webImage(first, true));
  expect((await sharp(card).metadata()).pages ?? 1).toBe(1);
});

it("transfers all four legacy columns, checks every download, and refuses early cleanup", async () => {
  const pg = new PGlite();
  try {
    const db = drizzle(pg);
    const all = readMigrationFiles(migrations);
    for (const migration of all.slice(0, 15))
      for (const query of migration.sql) await pg.exec(query);
    const retire = () =>
      pg.transaction(async (tx) => {
        for (const query of all[15]!.sql) await tx.exec(query);
      });
    const { media, files, blob } = fakeMedia(db);
    await repository(db).synchronize([guildId]);
    const gif = await animated(),
      png = await fixtureImage();
    const banner = { image: "attachment://banner.gif", channel: channelId, text: "Hi" };
    await db.update(guildSettings).set({ automation: { welcome: banner, farewell: banner } });
    await pg.query("UPDATE guild_settings SET welcome_banner=$1,farewell_banner=$1", [gif]);
    await pg.query(
      "INSERT INTO rank_cards(guild_id,user_id,revision,theme,background) VALUES ($1,$2,3,'moon',$3)",
      [guildId, actorId, png],
    );
    await pg.query("INSERT INTO icon_rotations(guild_id,revision,state) VALUES($1,1,'{}')", [
      guildId,
    ]);
    await pg.query("INSERT INTO icon_files(guild_id,id,bytes) VALUES($1,'original',$2)", [
      guildId,
      png,
    ]);
    const plan = await transfer(db, "plan");
    expect(plan.unique).toBe(3);
    expect(plan.items).toHaveLength(4);
    expect(plan.items[0]?.frames).toBe(2);
    expect(files.size).toBe(0);
    await expect(retire()).rejects.toThrow(/verified Fernn/);
    await expect(transfer(db, "clear", media)).rejects.toThrow(/unverified/);
    await transfer(db, "copy", media);
    await transfer(db, "copy", media);
    expect(blob.put).toHaveBeenCalledTimes(3);
    const [config] = await db.select().from(guildSettings);
    expect(config?.welcomeAssetId).toBe(config?.farewellAssetId);
    const stored = await media.find(guildId, "guild", config!.welcomeAssetId!);
    const item = files.get(stored.objectId)!;
    item.bytes = Buffer.alloc(gif.length);
    await expect(transfer(db, "clear", media)).rejects.toThrow(/integrity/);
    expect((await transfer(db, "plan")).items).toHaveLength(4);
    item.bytes = gif;
    await transfer(db, "clear", media);
    await retire();
    const restarted = mediaStore(db, blob, vi.fn());
    expect(await verifyLinks(restarted)).toMatchObject({ references: 4, unique: 3 });
    const store = automationStore(db, restarted);
    expect(await store.banner(guildId, "welcome", 0)).toEqual(gif);
    expect(await store.banner(guildId, "farewell", 0)).toEqual(gif);
    expect((await rankStore(db, restarted).read(guildId, actorId))?.background).toEqual(png);
    expect(await iconStore(db, restarted).file(guildId, "original")).toEqual(png);
    const columns = await pg.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND data_type='bytea'",
    );
    expect(columns.rows).toHaveLength(0);
  } finally {
    await pg.close();
  }
}, 30000);

it("retains shared references across deletes and retries orphan cleanup in its own private prefixes", async () => {
  const pg = new PGlite();
  try {
    const db = drizzle(pg);
    await migrate(db, migrations);
    await repository(db).synchronize([guildId, other]);
    const { media, files, add, blob, log } = fakeMedia(db);
    const bytes = await fixtureImage();
    const [asset, duplicate] = await Promise.all([
      media.put(guildId, "guild", bytes),
      media.put(guildId, "guild", Buffer.from(bytes)),
    ]);
    expect(duplicate.id).toBe(asset.id);
    expect(blob.put).toHaveBeenCalledTimes(1);
    const banner = { image: "attachment://banner.png", channel: channelId, text: "Hi" };
    const store = automationStore(db, media);
    await store.save(guildId, 0, { welcome: banner }, { kind: "welcome", bytes });
    await store.save(
      guildId,
      1,
      { welcome: banner, farewell: banner },
      { kind: "farewell", bytes },
    );
    expect(blob.put).toHaveBeenCalledTimes(1);
    await expect(media.read(other, "guild", asset.id)).rejects.toThrow();
    await expect(media.read(guildId, "rank:" + actorId, asset.id)).rejects.toThrow();
    await expect(
      store.save(other, 0, { welcome: banner }, { kind: "welcome", asset }),
    ).rejects.toThrow();
    await db.update(mediaAssets).set({ createdAt: new Date(0) });
    await store.save(guildId, 2, { farewell: banner });
    const orphan = add(mediaPrefix, bytes, 0),
      temp = add(stagingPrefix, bytes, 0),
      independent = add("elsewhere", bytes, 0);
    await media.collect();
    expect(files.has(orphan)).toBe(false);
    expect(files.has(temp)).toBe(false);
    expect(files.has(independent)).toBe(true);
    expect(await store.banner(guildId, "farewell", 3)).toEqual(bytes);
    const offline = mediaStore(
      db,
      {
        ...blob,
        load: async () => {
          throw Error("offline");
        },
      },
      log,
    );
    expect(await automationStore(db, offline).banner(guildId, "farewell", 3)).toBeNull();
    expect(await store.save(guildId, 3, {})).toBe(true);
    vi.mocked(blob.remove).mockRejectedValueOnce(Error("busy"));
    await media.collect();
    expect(files.has(asset.objectId)).toBe(true);
    await expect(
      store.save(guildId, 4, { welcome: banner }, { kind: "welcome", asset }),
    ).rejects.toThrow(/available/);
    await media.collect();
    expect(files.has(asset.objectId)).toBe(false);
    expect(await db.select().from(mediaAssets)).toHaveLength(0);
    vi.mocked(blob.put).mockRejectedValueOnce(Error("quota"));
    await expect(
      store.save(guildId, 4, { welcome: banner }, { kind: "welcome", bytes }),
    ).rejects.toThrow(/quota/);
    vi.mocked(blob.load).mockResolvedValueOnce(Buffer.alloc(bytes.length));
    await expect(
      store.save(guildId, 4, { welcome: banner }, { kind: "welcome", bytes }),
    ).rejects.toThrow(/integrity/);
    expect(await db.select().from(mediaAssets)).toHaveLength(0);
    expect((await store.read(guildId, true))?.revision).toBe(4);
    const recovered = await media.put(guildId, "guild", bytes);
    expect(await media.read(guildId, "guild", recovered.id)).toEqual(bytes);
    expect(
      await store.save(guildId, 3, { welcome: banner }, { kind: "welcome", asset: recovered }),
    ).toBe(false);
    expect(await store.banner(guildId, "welcome", 4)).toBeNull();
  } finally {
    await pg.close();
  }
}, 30000);

it("uses sealed one-shot uploads and preserves a GIF while checking tenant, privilege, revision, deletion and expiry", async () => {
  const pg = new PGlite();
  try {
    const db = drizzle(pg);
    await migrate(db, migrations);
    await repository(db).synchronize([guildId]);
    const { media, files, add, blob } = fakeMedia(db);
    const { guild, member } = fixture();
    Object.assign(guild, { available: true });
    guild.roles.cache = new Collection(guild.roles.cache);
    const client = { guilds: { cache: new Map([[guildId, guild]]) } } as unknown as Client;
    const services = {
      media,
      automation: automationStore(db, media),
      cards: rankStore(db, media),
      xp: xpStore(db),
    };
    const call = (body: unknown) => dashboard(client, db, services, actorId, guildId, body);
    const rpc = mediaBridge(client, services);
    const { publicKey, privateKey } = await generateKeyPair("ECDH-ES", { crv: "P-256" });
    const recipient = Buffer.from(
      (await exportSPKI(publicKey)).replace(/-----[^-]+-----|\s/g, ""),
      "base64",
    ).toString("base64url");
    async function send(request: MediaRequest): Promise<unknown> {
      const reply = await rpc.handle(actorId, guildId, { kind: "media", request, recipient });
      if (!reply.ok) return reply;
      expect(reply.sealed).not.toMatch(/one-use-|files\.squarecloud/);
      return JSON.parse(
        new TextDecoder().decode((await compactDecrypt(reply.sealed, privateKey)).plaintext),
      ) as unknown;
    }
    const hello = { purpose: "welcome", revision: 0 } as const;
    const welcome = { kind: "welcome", revision: 0, channel: channelId, text: "Hello!" };
    const gif = await animated();
    expect(action.safeParse({ ...welcome, image: gif.toString("base64") }).success).toBe(false);
    expect(await send({ ...hello, operation: "preview" })).toMatchObject({ error: "invalid" });
    const { id, token } = z
      .object({ id: z.uuid(), token: z.string() })
      .parse(await send({ ...hello, operation: "upload" }));
    expect(token).toBe("one-use-" + id);
    const staged = add(stagingPrefix + "/" + id, gif);
    const status = { ...hello, operation: "status", id } as const;
    expect(await send(status)).toEqual({ ready: false });
    await rpc.drain();
    expect(await send(status)).toEqual({ ready: true });
    expect(files.has(staged)).toBe(false);
    for (const [g, a] of [
      [other, actorId],
      [guildId, other],
    ] as const)
      expect(await resolveUpload(media, id, g, a, "welcome", 0)).toBeUndefined();
    expect(await call({ ...welcome, image: randomUUID() })).toMatchObject({ error: "invalid" });
    expect(
      await call({ ...welcome, kind: "farewell", reasons: ["leave"], image: id }),
    ).toMatchObject({ error: "invalid" });
    member.permissions = none;
    expect(await call({ ...welcome, image: id })).toMatchObject({ error: "denied" });
    expect(await send(status)).toMatchObject({ error: "denied" });
    member.permissions = admin;
    expect(await call({ ...welcome, image: id })).toMatchObject({
      ok: true,
      data: { media: { welcome: true } },
    });
    expect(await services.automation.banner(guildId, "welcome", 1)).toEqual(gif);
    expect(await call({ ...welcome, image: id })).toMatchObject({ error: "conflict" });
    expect(await send({ ...hello, operation: "preview", revision: 1 })).toMatchObject({
      mime: "image/gif",
      size: gif.length,
    });
    expect(await call({ ...welcome, revision: 1, text: "Updated" })).toMatchObject({
      ok: true,
      data: { media: { welcome: true } },
    });
    expect(await call({ ...welcome, revision: 2, image: null })).toMatchObject({
      ok: true,
      data: { media: { welcome: false } },
    });
    member.permissions = none;
    const card = { purpose: "card", revision: 0 } as const;
    const begin = async () =>
      z.object({ id: z.uuid() }).parse(await send({ ...card, operation: "upload" })).id;
    const upload = await begin();
    add(stagingPrefix + "/" + upload, await fixtureImage());
    await send({ ...card, operation: "status", id: upload });
    await rpc.drain();
    const style = { kind: "card", revision: 0, theme: "auto", accent: null };
    expect(await call({ ...style, image: upload })).toMatchObject({
      ok: true,
      data: { media: { card: true } },
    });
    vi.mocked(blob.load).mockClear();
    expect(await call({ ...style, theme: "moon", revision: 1 })).toMatchObject({
      ok: true,
      data: { media: { card: true } },
    });
    expect(blob.load).not.toHaveBeenCalled();
    expect(await call({ ...style, image: null, revision: 2 })).toMatchObject({
      ok: true,
      data: { media: { card: false } },
    });
    expect(await send({ ...card, operation: "upload" })).toMatchObject({ error: "conflict" });
    const more = { ...card, revision: 3 };
    const expired = z.object({ id: z.uuid() }).parse(await send({ ...more, operation: "upload" }));
    await db
      .update(mediaUploads)
      .set({ expiresAt: new Date(0) })
      .where(eq(mediaUploads.id, expired.id));
    expect(await send({ ...more, operation: "status", id: expired.id })).toMatchObject({
      error: "invalid",
    });
    const bad = z.object({ id: z.uuid() }).parse(await send({ ...more, operation: "upload" }));
    add(stagingPrefix + "/" + bad.id, Buffer.alloc(690));
    const poll = { ...more, operation: "status", id: bad.id } as const;
    await send(poll);
    await rpc.drain();
    expect(await send(poll)).toMatchObject({ error: "invalid" });
    const issue = async () =>
      z.object({ id: z.uuid() }).parse(await send({ ...more, operation: "upload" })).id;
    const missing = await issue();
    const empty = { ...more, operation: "status", id: missing } as const;
    await send(empty);
    await rpc.drain();
    expect(await send(empty)).toMatchObject({ error: "unavailable" });
    const multiple = await issue();
    add(stagingPrefix + "/" + multiple, gif);
    add(stagingPrefix + "/" + multiple, gif);
    const ambiguous = { ...empty, id: multiple };
    await send(ambiguous);
    await rpc.drain();
    expect(await send(ambiguous)).toMatchObject({ error: "unavailable" });
    expect(await send({ ...more, operation: "upload" })).toMatchObject({ error: "limited" });
    await db.update(mediaUploads).set({ expiresAt: sql`now() - interval '1 second'` });
    await media.collect();
    expect(await db.select().from(mediaUploads)).toHaveLength(0);
  } finally {
    await pg.close();
  }
}, 30000);
