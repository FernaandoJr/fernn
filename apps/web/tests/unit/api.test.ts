import { describe, it, expect, vi, afterEach } from "vitest";
import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from "axios";
import { reply } from "@fernn/contract";
import { apiError, ApiError, httpError, asFailure } from "@/lib/http/errors";
import { postJSON } from "@/lib/http/client";
import { createQueryClient, retryRead } from "@/lib/query/client";
import { dashboardData } from "../fixtures/dashboard";
import { dashboardKey, dashboardOptions } from "@/features/dashboard/queries";
import { requestDashboard } from "@/features/dashboard/api";

const data = dashboardData();
const scope = { actorId: data.player.id, guildId: data.server.id };
const read = { kind: "read" } as const;
afterEach(() => {
  vi.useRealTimers();
});
describe("contract", () => {
  it("accepts admin and member snapshots and strips unexpected properties", () => {
    const response = reply.parse({ ok: true, data: { ...data, secret: "private" } });
    expect(response).toEqual({ ok: true, data });
    expect(reply.safeParse({ ok: true, data: { ...data, admin: undefined } }).success).toBe(true);
  });
  it.each([
    { server: {} },
    { admin: {} },
    { player: { ...data.player, id: "not an id" } },
    { history: [{ day: -1 }] },
  ])("rejects malformed data", (partial) => {
    expect(reply.safeParse({ ok: true, data: { ...data, ...partial } }).success).toBe(false);
  });
});
describe("internal HTTP", () => {
  it.each(["dashboard/../auth", "media/123", "media/https://invalid.example"] as const)(
    "rejects %s before sending",
    async (path) => {
      await expect(postJSON(path, {})).rejects.toMatchObject({ code: "invalid" });
    },
  );
  it.each([
    [400, "invalid"],
    [401, "unauthorized"],
    [403, "denied"],
    [404, "notFound"],
    [409, "conflict"],
    [429, "limited"],
    [503, "unavailable"],
  ] as const)("maps %i", (status, code) => {
    const error = httpError(status, { error: "invalid" });
    expect(error.code).toBe(code);
    expect(retryRead(0, error)).toBe(status === 503);
    expect(retryRead(1, error)).toBe(false);
  });
  it("honors Retry-After in seconds and HTTP dates", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    expect(httpError(429, {}, "10").retryAt).toEqual(10_000);
    expect(httpError(429, {}, new Date(9000).toUTCString()).retryAt).toEqual(9000);
    expect(httpError(429, {}, "x").retryAt).toEqual(60_000);
  });
  it("drops Axios request details from errors and handles cancellation", () => {
    const config: InternalAxiosRequestConfig = {
      headers: new AxiosHeaders({ authorization: "secret" }),
    };
    const error = apiError(new AxiosError("secret", "ECONNABORTED", config));
    expect(error.code).toBe("timeout");
    expect(JSON.stringify(error)).not.toContain("secret");
    expect(apiError(new axios.CanceledError("stop")).code).toBe("cancelled");
    expect(apiError(new DOMException("stop", "AbortError")).code).toBe("cancelled");
    expect(apiError(new DOMException("slow", "TimeoutError")).code).toBe("timeout");
    expect(apiError(new AxiosError("offline", "ERR_NETWORK")).code).toBe("network");
    expect(asFailure(new ApiError("unauthorized"))).toBe("denied");
    expect(asFailure(new ApiError("invalid"))).toBe("invalid");
    expect(asFailure(new Error("secret"))).toBe("unavailable");
  });
});
vi.mock("@/lib/http/client", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/http/client")>();
  return { postJSON: vi.fn(original.postJSON) };
});
describe("snapshot cache", () => {
  it("shares one in-flight read and isolates both account and guild", async () => {
    const client = createQueryClient();
    const request = vi.mocked(postJSON).mockResolvedValue({ ok: true, data });
    const options = dashboardOptions(scope);
    await Promise.all([client.fetchQuery(options), client.fetchQuery(options)]);
    expect(await client.fetchQuery(options)).toEqual(data);
    expect(request).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(dashboardKey({ ...scope, actorId: "other" }))).toBeUndefined();
    expect(client.getQueryData(dashboardKey({ ...scope, guildId: "other" }))).toBeUndefined();
    expect(createQueryClient().getQueryData(options.queryKey)).toBeUndefined();
    client.clear();
  });
  it("passes cancellation to transport", async () => {
    const client = createQueryClient();
    const request = vi.mocked(postJSON).mockImplementationOnce(() => new Promise(() => {}));
    const task = client.fetchQuery(dashboardOptions(scope));
    const signal = request.mock.calls[0]?.[2];
    await client.cancelQueries();
    await expect(task).rejects.toThrow();
    expect(signal?.aborted).toBe(true);
    client.clear();
  });
  it.each([
    [
      { ok: true, data: { ...data, player: { ...data.player, id: "123456789012345678" } } },
      "denied",
    ],
    [
      { ok: true, data: { ...data, server: { ...data.server, id: "123456789012345678" } } },
      "denied",
    ],
    [{ ok: false, error: "limited" }, "limited"],
    [{}, "malformed"],
  ] as const)("rejects unsafe replies", async (response, code) => {
    vi.mocked(postJSON).mockResolvedValueOnce(response);
    await expect(requestDashboard(scope, read)).rejects.toMatchObject({ code });
  });
  it("refetches stale data without overwriting confirmed values on error", async () => {
    vi.useFakeTimers();
    const client = createQueryClient();
    const options = dashboardOptions(scope);
    client.setQueryData(options.queryKey, data);
    vi.advanceTimersByTime(30001);
    vi.mocked(postJSON).mockResolvedValueOnce({ ok: true, data: {} });
    await expect(client.fetchQuery(options)).rejects.toMatchObject({ code: "malformed" });
    expect(client.getQueryData(options.queryKey)).toEqual(data);
    client.clear();
  });
});
