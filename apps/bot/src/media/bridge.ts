import { CompactEncrypt, importSPKI } from "jose";
import { type Client } from "discord.js";
import { and, eq, gt, sql } from "drizzle-orm";
import { mediaEnvelope, snowflake, type MediaReply, type MediaPurpose } from "@fernn/contract";
import { mediaUploads as uploads, guildSettings } from "@fernn/database/schema";
import { canAccess } from "../database/access.ts";
import type { Services } from "../database/session.ts";
import { stagingPrefix } from "./blob.ts";
import { scopeOf, pin, type MediaStore } from "./store.ts";
import { webImage } from "./images.ts";
import { failure } from "../log.ts";

type Job = typeof uploads.$inferSelect;
const scope = (purpose: MediaPurpose, actor: string) =>
  scopeOf(purpose === "card" ? actor : undefined);
function match(
  id: string,
  guildId: string,
  actor: string,
  purpose: MediaPurpose,
  revision: number,
) {
  return and(
    eq(uploads.id, id),
    eq(uploads.guildId, guildId),
    eq(uploads.actor, actor),
    eq(uploads.purpose, purpose),
    eq(uploads.revision, revision),
    gt(uploads.expiresAt, new Date()),
  );
}
// The optimistic revision is also the single-use guard. Successful writes advance it.
export async function resolveUpload(
  media: MediaStore | undefined,
  id: string,
  guildId: string,
  actor: string,
  purpose: MediaPurpose,
  revision: number,
) {
  if (!media) return;
  const [job] = await media.db
    .select()
    .from(uploads)
    .where(match(id, guildId, actor, purpose, revision));
  if (job?.status !== "ready" || !job.assetId) return;
  return media.find(guildId, scope(purpose, actor), job.assetId);
}

async function processUpload(media: MediaStore, job: Job) {
  const { db, blob, log } = media;
  const condition = and(eq(uploads.id, job.id), eq(uploads.status, "processing"));
  let staged: string | undefined;
  try {
    let found;
    for await (const item of blob.list(stagingPrefix + "/" + job.id)) {
      if (
        found ||
        !item.private ||
        item.size < 512 ||
        item.size > 5242880 ||
        !(
          Date.parse(item.created_at) >= job.createdAt.getTime() - 5000 &&
          Date.parse(item.created_at) <= job.expiresAt.getTime()
        )
      )
        throw Error("invalid staged object");
      found = item;
    }
    if (!found) throw Error("no staged file");
    staged = found.id;
    const bytes = await blob.load(staged, found.size);
    const processed = await webImage(bytes, job.purpose === "card").catch(() => undefined);
    if (!processed) {
      await db.update(uploads).set({ status: "invalid" }).where(condition);
      return;
    }
    const asset = await media.put(job.guildId, scope(job.purpose, job.actor), processed);
    await db.transaction(async (tx) => {
      await pin(tx, asset);
      await tx.update(uploads).set({ assetId: asset.id, status: "ready" }).where(condition);
    });
  } catch (err) {
    log("media.upload_failed", failure(err));
    await db.update(uploads).set({ status: "unavailable" }).where(condition);
  } finally {
    if (staged)
      await blob
        .remove(staged)
        .catch((err: unknown) => log("media.staging_cleanup_failed", failure(err)));
  }
}

export function mediaBridge(client: Client, services: Services) {
  const tasks = new Set<Promise<void>>();
  async function handle(actor: string, guildId: string, input: unknown): Promise<MediaReply> {
    const parsed = mediaEnvelope.safeParse(input);
    if (
      !parsed.success ||
      !snowflake.safeParse(actor).success ||
      !snowflake.safeParse(guildId).success
    )
      return { ok: false, error: "invalid" };
    const { request, recipient } = parsed.data;
    const { purpose, revision } = request;
    const guild = client.guilds.cache.get(guildId);
    const member = guild?.available
      ? await guild.members.fetch({ user: actor, force: true }).catch(() => undefined)
      : undefined;
    if (!member || !canAccess(member, purpose)) return { ok: false, error: "denied" };
    const { media, cards } = services;
    if (!media || !cards) return { ok: false, error: "unavailable" };
    const { db, blob } = media;
    let assetId: string | null | undefined;
    if (purpose === "card") {
      const row = await cards.metadata(guildId, actor);
      if ((row?.revision ?? 0) !== revision) return { ok: false, error: "conflict" };
      assetId = row?.backgroundAssetId;
    } else {
      const [row] = await db
        .select({
          revision: guildSettings.revision,
          welcome: guildSettings.welcomeAssetId,
          farewell: guildSettings.farewellAssetId,
        })
        .from(guildSettings)
        .where(eq(guildSettings.guildId, guildId));
      if (row?.revision !== revision) return { ok: false, error: "conflict" };
      assetId = row[purpose];
    }
    // The web server retains the ephemeral private key. Only ciphertext crosses PostgreSQL.
    const recipientKey = await importSPKI(
      "-----BEGIN PUBLIC KEY-----\n" +
        Buffer.from(recipient, "base64url").toString("base64") +
        "\n-----END PUBLIC KEY-----",
      "ECDH-ES",
    );
    async function deliver(result: object): Promise<MediaReply> {
      const sealed = await new CompactEncrypt(Buffer.from(JSON.stringify(result)))
        .setProtectedHeader({ alg: "ECDH-ES", enc: "A256GCM" })
        .encrypt(recipientKey);
      return { ok: true, sealed };
    }
    if (request.operation === "preview") {
      if (!assetId) return { ok: false, error: "invalid" };
      const asset = await media.find(guildId, scope(purpose, actor), assetId);
      return deliver({
        url: await blob.url(asset.objectId),
        mime: asset.mime,
        size: asset.size,
        sha256: asset.sha256,
      });
    }
    if (request.operation === "upload") {
      const [recent] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(uploads)
        .where(
          and(
            gt(uploads.createdAt, new Date(Date.now() - 60000)),
            sql`(${uploads.actor}=${actor} OR ${uploads.guildId}=${guildId})`,
          ),
        );
      if (recent && recent.total >= 6) return { ok: false, error: "limited" };
      const [job] = await db
        .insert(uploads)
        .values({ actor, guildId, revision, purpose, expiresAt: new Date(Date.now() + 300000) })
        .returning();
      return deliver({ id: job!.id, token: await blob.ticket(job!.id) });
    }
    const where = match(request.id, guildId, actor, purpose, revision);
    const [job] = await db.select().from(uploads).where(where);
    if (!job) return { ok: false, error: "invalid" };
    if (job.status === "invalid" || job.status === "unavailable")
      return { ok: false, error: job.status };
    if (job.status === "issued" && tasks.size < 2) {
      const [claimed] = await db
        .update(uploads)
        .set({ status: "processing" })
        .where(and(where, eq(uploads.status, "issued")))
        .returning();
      if (claimed) {
        const task = processUpload(media, claimed)
          .catch((err: unknown) => media.log("media.worker_failed", failure(err)))
          .finally(() => tasks.delete(task));
        tasks.add(task);
      }
    }
    return deliver({ ready: job.status === "ready" });
  }
  return { handle, drain: () => Promise.all(tasks) };
}
