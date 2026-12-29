import { afterEach, expect, it, vi } from "vitest";
import { digest, imageCache } from "../../src/media/cache.ts";
import { download, mediaPrefix, stagingPrefix, squareStore } from "../../src/media/blob.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("coalesces reads, bounds LRU by bytes, expires and retries failed reads", async () => {
  vi.useFakeTimers();
  const cache = imageCache(4, 100);
  const load = vi.fn(async () => Buffer.from("ok"));
  const get = (key: string) => cache.get(key, load);
  await Promise.all([get("a"), get("a")]);
  await get("b");
  await get("a");
  await get("c");
  expect(cache.stats()).toEqual({ used: 4, hits: 2, misses: 3 });
  await get("a");
  await get("b");
  expect(load).toHaveBeenCalledTimes(4);
  vi.advanceTimersByTime(100);
  await get("b");
  expect(load).toHaveBeenCalledTimes(5);
  cache.forget("b");
  await expect(
    cache.get("b", async () => {
      throw Error("offline");
    }),
  ).rejects.toThrow("offline");
  await get("b");
  await cache.get("big", async () => Buffer.alloc(5));
  expect(cache.stats()).toEqual({ used: 4, hits: 3, misses: 8 });
});

const url = "https://files.squarecloud.dev/example";
const file = Buffer.alloc(512, 42);
const ok = (response: unknown) => Response.json({ status: "success", response });
const error = (status: number, code: string) =>
  Response.json({ status: "error", code }, { status });
it("uses the Square SDK with private immutable storage, scoped tickets and paginated reads", async () => {
  const object = { id: "opaque", size: 512, private: true };
  const http = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(error(429, "LIMITED"))
    .mockResolvedValueOnce(ok(object))
    .mockResolvedValueOnce(ok({ token: "once" }))
    .mockResolvedValueOnce(ok({ url, private: true }))
    .mockResolvedValueOnce(new Response(file))
    .mockResolvedValueOnce(ok({ objects: [object], continuationToken: "more" }))
    .mockResolvedValueOnce(ok({ objects: [] }))
    .mockResolvedValueOnce(
      ok({
        usage: { storage: 512 },
        plan: { included: 1000 },
        downloads: { count: 1, bytes: 512, limit_count: 2, limit_bytes: 1024 },
      }),
    )
    .mockResolvedValueOnce(ok({}))
    .mockResolvedValueOnce(error(404, "OBJECT_NOT_FOUND"));
  vi.stubGlobal("fetch", http);
  const api = squareStore("fixture");
  expect(await api.put(file, "png", digest(file))).toBe("opaque");
  const query = new URL(new Request(http.mock.calls[1]![0]).url).searchParams;
  expect(Object.fromEntries(query)).toMatchObject({
    prefix: mediaPrefix,
    private: "true",
    checksum_sha256: digest(file),
  });
  expect(await api.ticket("job")).toBe("once");
  expect(await new Response(http.mock.calls[2]![1]?.body).json()).toMatchObject({
    max_size: 5242880,
    name: "upload",
    prefix: stagingPrefix + "/job",
    private: true,
    expires_in: 120,
    max_uses: 1,
  });
  expect(await api.load("opaque", 512)).toEqual(file);
  expect(http.mock.calls[4]?.[1]).toMatchObject({ redirect: "error" });
  expect(http.mock.calls[4]?.[1]?.headers).toBeUndefined();
  const objects = [];
  for await (const item of api.list(mediaPrefix)) objects.push(item);
  expect(objects).toEqual([object]);
  expect(new URL(new Request(http.mock.calls[6]![0]).url).searchParams.get("cursor")).toBe("more");
  expect(await api.usage()).toEqual({
    storage: 512,
    included: 1000,
    downloads: 1,
    downloadBytes: 512,
    downloadCountLimit: 2,
    downloadLimit: 1024,
  });
  await api.remove("opaque");
  await api.remove("opaque");
  expect(http).toHaveBeenCalledTimes(10);
});
it("rejects unexpected hosts, byte counts, public responses, quota and access failures", async () => {
  const http = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(file))
    .mockResolvedValueOnce(new Response(Buffer.alloc(513)))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(ok({ url, private: false }))
    .mockResolvedValueOnce(ok({ id: "public", private: false, size: 512 }))
    .mockResolvedValueOnce(error(403, "QUOTA_EXCEEDED"))
    .mockResolvedValueOnce(error(403, "FORBIDDEN"));
  vi.stubGlobal("fetch", http);
  for (const source of [
    url.replace(".dev", ".dev.invalid"),
    url.replace("//", "//user@"),
    "http://files.squarecloud.dev/",
  ])
    await expect(download(source, 512)).rejects.toThrow("invalid");
  await expect(download(url, 5242881)).rejects.toThrow("invalid");
  expect(http).not.toHaveBeenCalled();
  await expect(download(url, 513)).rejects.toThrow("truncated");
  await expect(download(url, 512)).rejects.toThrow("oversized");
  await expect(download(url, 512)).rejects.toThrow("unavailable");
  const api = squareStore("fixture");
  await expect(api.url("public")).rejects.toThrow("private");
  await expect(api.put(file, "png", digest(file))).rejects.toThrow("policy");
  await expect(squareStore("fixture").put(file, "png", digest(file))).rejects.toMatchObject({
    code: "QUOTA_EXCEEDED",
  });
  await expect(api.remove("opaque")).rejects.toMatchObject({ code: "FORBIDDEN" });
});
