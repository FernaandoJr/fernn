import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import sharp from "sharp";
import { mediaStore, type Database } from "../src/media/store.ts";
import { type BlobStore, mediaPrefix } from "../src/media/blob.ts";
export function fixtureImage(color = "pink") {
  return sharp({ create: { width: 64, height: 64, channels: 3, background: color } })
    .png({ compressionLevel: 0 })
    .toBuffer();
}
export function fakeMedia(db: Database) {
  const files = new Map<string, { bytes: Buffer; time: number }>();
  const log = vi.fn();
  function add(prefix: string, bytes: Buffer, time = Date.now()) {
    const id = prefix + "/" + randomUUID();
    files.set(id, { bytes, time });
    return id;
  }
  const blob: BlobStore = {
    put: vi.fn(async (bytes: Buffer) => add(mediaPrefix, bytes)),
    ticket: async (id) => "one-use-" + id,
    url: async (id) => "https://files.squarecloud.dev/" + id,
    load: vi.fn(async (id: string) => {
      const obj = files.get(id);
      if (!obj) throw Error("missing");
      return obj.bytes;
    }),
    async *list(prefix) {
      for (const [id, { bytes, time }] of files)
        if (id.startsWith(prefix + "/"))
          yield { id, size: bytes.length, private: true, created_at: new Date(time).toISOString() };
    },
    remove: vi.fn(async (id: string) => {
      files.delete(id);
    }),
    usage: async () => ({ objects: files.size }),
  };
  return { files, add, blob, log, media: mediaStore(db, blob, log) };
}
