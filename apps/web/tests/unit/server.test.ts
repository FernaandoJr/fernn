import { vi, afterEach, it, expect } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { GET as identity } from "@/app/api/identity/route";
import { requestIdentity, listGuilds } from "@/lib/session";
import { currentGuilds } from "@/lib/http/discord.server";
const { query, getSession, getAccessToken } = vi.hoisted(() => ({
  query: vi.fn(),
  getSession: vi.fn(),
  getAccessToken: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: () => new Headers() }));
vi.mock("@/lib/auth", () => ({
  backend: () => ({ pool: { query }, auth: { api: { getSession, getAccessToken } } }),
}));
const actor = "234567890123456789";
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
it.each([
  [true, true, 200],
  [true, false, 503],
  [false, false, 503],
] as const)("reports database=%s bot=%s with the actual body", async (database, bot, code) => {
  if (database) query.mockResolvedValue({ rows: [{ online: bot }] });
  else query.mockRejectedValue(new Error("secret"));
  const response = await health();
  expect(response.status).toBe(code);
  expect(await response.json()).toEqual({ database, bot });
  expect(response.headers.get("cache-control")).toBe("no-store");
});
it("checks a stale account before the bridge and never trusts the account hint as a session", async () => {
  const request = (expected?: string) =>
    new Request("https://test.invalid/api/dashboard", {
      headers: expected ? { "X-Fernn-Actor": expected } : {},
    });
  getSession.mockResolvedValueOnce(null).mockResolvedValue({ user: { name: "Name", id: "id" } });
  query.mockResolvedValue({ rows: [{ account: "private", id: actor }] });
  expect(await requestIdentity(request(actor))).toBeNull();
  expect(await requestIdentity(request("734567890123456789"))).toBeNull();
  expect((await requestIdentity(request(actor)))?.actor).toBe(actor);
  expect((await requestIdentity(request()))?.actor).toBe(actor);
});
it("exposes only the Discord id for a restored tab and fails closed", async () => {
  getSession
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({
      user: { name: "Name", id: "id", image: "https://cdn.discordapp.com/avatar" },
    })
    .mockRejectedValueOnce(Error("secret"));
  query.mockResolvedValue({ rows: [{ account: "private", id: actor }] });
  expect((await identity()).status).toBe(401);
  const response = await identity();
  expect(await response.json()).toEqual({ actor });
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect((await identity()).status).toBe(503);
});
it("limits the guild token to Discord and drops status details on failure", async () => {
  const requests: Request[] = [];
  vi.stubGlobal("fetch", (input: Request) => {
    requests.push(input);
    return Promise.resolve(Response.json({ secret: true }, { status: 503 }));
  });
  const failure: unknown = await currentGuilds("example-secret").catch((error: unknown) => error);
  expect(failure).toMatchObject({ code: "unavailable", status: 503 });
  expect(JSON.stringify(failure)).not.toContain("secret");
  const req = requests[0]!;
  expect(req.url).toBe("https://discord.com/api/v10/users/@me/guilds?limit=200");
  expect(req.redirect).toBe("error");
  expect(req.cache).toBe("no-store");
  expect(req.headers.get("authorization")).toBe("Bearer example-secret");
});
it("distinguishes an empty guild list from a missing heartbeat and filters invitations", async () => {
  const user = { actor, name: "Name", account: "id", headers: new Headers(), avatar: null };
  getAccessToken.mockResolvedValue({ accessToken: "token" });
  const remote = vi
    .fn()
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(
      Response.json([
        { id: actor, name: "A", owner: false, permissions: "0" },
        { id: "334567890123456789", name: "B", owner: true, permissions: "0" },
        { id: "434567890123456789", name: "C", owner: false, permissions: "0" },
      ]),
    );
  vi.stubGlobal("fetch", remote);
  query
    .mockResolvedValueOnce({ rows: [{ guilds: [] }] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValue({ rows: [{ guilds: [actor] }] });
  expect(await listGuilds(user)).toEqual([]);
  await expect(listGuilds(user)).rejects.toThrow("bot.offline");
  expect((await listGuilds(user)).map((g) => g.name)).toEqual(["A", "B"]);
});
