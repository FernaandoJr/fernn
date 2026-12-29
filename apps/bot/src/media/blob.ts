import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { SquareCloudBlob, SquareCloudBlobError } from "@squarecloud/blob";
import { maxBannerBytes } from "../discord/banners.ts";

export const mediaPrefix = "fernn/dev/media";
export const stagingPrefix = "fernn/dev/staging";
export type Stored = { id: string; size: number; private: boolean; created_at: string };
export type BlobStore = {
  put: (bytes: Buffer, extension: string, hash: string) => Promise<string>;
  ticket: (id: string) => Promise<string>;
  url: (id: string) => Promise<string>;
  load: (id: string, size: number) => Promise<Buffer>;
  list: (prefix: string) => AsyncIterable<Stored>;
  remove: (id: string) => Promise<void>;
  usage: () => Promise<Record<string, number>>;
};
export async function download(url: string, size: number) {
  const link = new URL(url);
  if (
    link.origin !== "https://files.squarecloud.dev" ||
    link.username ||
    link.password ||
    size < 512 ||
    size > maxBannerBytes
  )
    throw Error("invalid blob");
  const response = await fetch(link, { redirect: "error", signal: AbortSignal.timeout(10000) });
  if (!response.ok || !response.body) throw Error("blob unavailable");
  const reader = response.body.getReader();
  const bytes = Buffer.alloc(size);
  let offset = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (offset + chunk.value.length > size) {
      await reader.cancel();
      throw Error("oversized blob");
    }
    bytes.set(chunk.value, offset);
    offset += chunk.value.length;
  }
  if (offset !== size) throw Error("truncated blob");
  return bytes;
}

export function squareStore(key: string): BlobStore {
  const api = new SquareCloudBlob(key, { maxRetries: 2 });
  let pending = Promise.resolve();
  async function url(id: string) {
    const result = await api.downloadUrl(id, { expires: 120 });
    if (!result.private) throw Error("expected private blob");
    return result.url;
  }
  return {
    async put(bytes, extension, hash) {
      // Keep uploads serialized. Browser uploads share the account's rate limit.
      const task = pending.then(async () => {
        const name = randomUUID();
        for (let attempt = 0; ; attempt++) {
          try {
            const saved = await api.put(bytes, {
              name,
              prefix: mediaPrefix,
              filename: name + "." + extension,
              private: true,
              checksum_sha256: hash,
            });
            if (!saved.private || saved.url || saved.expires_at || saved.size !== bytes.length)
              throw Error("unexpected blob policy");
            return saved.id;
          } catch (error) {
            if (!(error instanceof SquareCloudBlobError) || error.status !== 429 || attempt >= 2)
              throw error;
            await delay(1100 * (attempt + 1));
          }
        }
      });
      pending = task.then(
        () => delay(1050),
        () => delay(1050),
      );
      return task;
    },
    async ticket(id) {
      const { token } = await api.uploadTokens.create({
        prefix: stagingPrefix + "/" + id,
        name: "upload",
        private: true,
        allowed_extensions: ["png", "jpeg", "jpg", "gif", "webp"],
        max_size: maxBannerBytes,
        expires_in: 120,
        max_uses: 1,
      });
      return token;
    },
    url,
    async load(id, size) {
      return download(await url(id), size);
    },
    list(prefix) {
      return api.list({ prefix: prefix + "/", private: true });
    },
    async remove(id) {
      try {
        await api.delete(id);
      } catch (error) {
        if (
          !(error instanceof SquareCloudBlobError) ||
          !["NOT_FOUND", "OBJECT_NOT_FOUND"].includes(error.code)
        )
          throw error;
      }
    },
    async usage() {
      const { usage, plan, downloads } = await api.stats();
      return {
        storage: usage.storage,
        included: plan.included,
        downloads: downloads.count,
        downloadBytes: downloads.bytes,
        downloadLimit: downloads.limit_bytes,
        downloadCountLimit: downloads.limit_count,
      };
    },
  };
}
