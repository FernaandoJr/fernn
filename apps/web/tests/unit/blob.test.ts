import { it, expect, vi, afterEach } from "vitest";
import { sendToBlob } from "@/lib/http/blob";

afterEach(() => {
  vi.unstubAllGlobals();
});
it("uses a direct upload with no cookies, no referrer and rejected redirects", async () => {
  const file = new File([new Uint8Array(512)], "photo.png", { type: "image/png" });
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    expect(request.credentials).toBe("omit");
    expect(request.redirect).toBe("error");
    expect(request.referrerPolicy).toBe("no-referrer");
    expect(request.url).toBe("https://blob.squarecloud.app/v1/objects?name=upload");
    expect(request.headers.get("authorization")).toBe("ephemeral");
    expect(request.headers.get("content-type")).toContain("multipart/form-data; boundary=");
    return Response.json({ status: "success" });
  });
  vi.stubGlobal("fetch", fetch);
  await sendToBlob(file, "ephemeral", new AbortController().signal);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it.each([401, 403])("keeps a Blob %i isolated from Discord authorization", async (status) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status })),
  );
  const file = new File([new Uint8Array(600)], "photo.png", { type: "image/png" });
  await expect(sendToBlob(file, "expired", new AbortController().signal)).rejects.toMatchObject({
    code: "unavailable",
    status,
  });
});
