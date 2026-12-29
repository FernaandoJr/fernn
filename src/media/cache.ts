import { createHash } from "node:crypto";
export function digest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function imageCache(maxBytes = 32 * 1024 * 1024, ttl = 15 * 60_000) {
  const entries = new Map<string, { bytes: Buffer; expires: number }>();
  const pending = new Map<string, Promise<Buffer>>();
  let used = 0,
    hits = 0,
    misses = 0;
  function forget(id: string) {
    const old = entries.get(id);
    if (old) {
      entries.delete(id);
      used -= old.bytes.length;
    }
  }
  async function get(id: string, load: () => Promise<Buffer>) {
    const current = entries.get(id);
    if (current && current.expires > Date.now()) {
      hits++;
      entries.delete(id);
      entries.set(id, current);
      return current.bytes;
    }
    forget(id);
    const task = pending.get(id);
    if (task) {
      hits++;
      return task;
    }
    misses++;
    const next = load()
      .then((bytes) => {
        if (bytes.length <= maxBytes) {
          while (used + bytes.length > maxBytes) forget(entries.keys().next().value!);
          entries.set(id, { bytes, expires: Date.now() + ttl });
          used += bytes.length;
        }
        return bytes;
      })
      .finally(() => pending.delete(id));
    pending.set(id, next);
    return next;
  }
  return { get, forget, stats: () => ({ used, hits, misses }) };
}
