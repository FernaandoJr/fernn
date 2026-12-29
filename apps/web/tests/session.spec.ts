import { test, expect } from "@playwright/test";
test("session boundary and Discord scopes", async ({ request, baseURL }) => {
  if (!baseURL) throw Error("Missing Playwright baseURL");
  const origin = new URL(baseURL).origin;
  const identity = await request.get("/api/identity");
  expect(identity.status()).toBe(401);
  expect(identity.headers()["cache-control"]).toContain("no-store");
  const api = "/api/dashboard/123456789012345678";
  expect((await request.post(api, { headers: { origin }, data: { kind: "read" } })).status()).toBe(
    401,
  );
  expect(
    (await request.post("/api/auth/get-access-token", { headers: { origin }, data: {} })).status(),
  ).toBe(404);
  expect(
    (
      await request.post("/api/auth/sign-in/social", {
        headers: { origin: "https://invalid.example" },
        data: { provider: "discord" },
      })
    ).status(),
  ).toBe(403);
  for (const extra of [
    { scopes: ["email"] },
    { callbackURL: "https://invalid.example" },
    { provider: "other" },
  ]) {
    expect(
      (
        await request.post("/api/auth/sign-in/social", {
          headers: { origin },
          data: { provider: "discord", callbackURL: "/pt-BR/dashboard", ...extra },
        })
      ).status(),
    ).toBe(400);
  }
  const media = "/api/media/123456789012345678";
  const data = { operation: "upload", purpose: "card", revision: 1 };
  expect(
    (await request.post(media, { headers: { origin: "https://invalid.example" }, data })).status(),
  ).toBe(403);
  for (const body of [data, { ...data, objectId: "arbitrary" }]) {
    expect((await request.post(media, { headers: { origin }, data: body })).status()).toBe(
      "objectId" in body ? 400 : 401,
    );
  }
  expect((await request.get(media + "?purpose=card&revision=1")).status()).toBe(403);
  const login = await request.post("/api/auth/sign-in/social", {
    headers: { origin },
    data: { provider: "discord", callbackURL: "/pt-BR/dashboard" },
  });
  expect(login.status()).toBe(200);
  const redirect = new URL(((await login.json()) as { url: string }).url);
  expect(redirect.origin).toBe("https://discord.com");
  expect(redirect.searchParams.get("scope")?.split(" ").sort()).toEqual(["guilds", "identify"]);
  expect(redirect.searchParams.get("redirect_uri")).toBe(origin + "/api/auth/callback/discord");
  expect(redirect.searchParams.get("state")).toBeTruthy();
});
