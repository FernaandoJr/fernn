import { test, expect } from "@playwright/test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { randomBytes } from "node:crypto";
import { createBackend } from "../lib/auth";

test("Discord consent, encrypted account tokens, session and sign-out with an isolated provider", async () => {
  const origin = "http://localhost:3000";
  const { pool, options } = createBackend({
    NODE_ENV: "test",
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: randomBytes(40).toString("hex"),
    DISCORD_CLIENT_ID: "123456789012345678",
    DISCORD_CLIENT_SECRET: "test-provider-secret-value",
    WEB_DATABASE_URL: "postgresql://fernn_test:local@127.0.0.1:5432/fernn_test",
  });
  const db = {
    user: [],
    session: [],
    account: [] as { accountId: string; id: string; accessToken: string }[],
    verification: [],
  };
  const original = globalThis.fetch;
  const discordId = "234567890123456789";
  const accessToken = randomBytes(32).toString("hex");
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== "https://discord.com") throw Error("Unexpected provider");
    if (url.pathname === "/api/oauth2/token")
      return Response.json({
        access_token: accessToken,
        token_type: "Bearer",
        scope: "identify guilds",
        refresh_token: "test-refresh",
        expires_in: 3600,
      });
    if (decodeURIComponent(url.pathname) === "/api/users/@me")
      return Response.json({
        id: discordId,
        username: "Fernn Test",
        avatar: null,
        discriminator: "0",
        verified: false,
      });
    throw Error("Unexpected route " + url.pathname);
  };
  try {
    const auth = betterAuth({ ...options, database: memoryAdapter(db) });
    const cookies = new Map<string, string>();
    const send = async (path: string, body?: object) => {
      const r = await auth.handler(
        new Request(origin + "/api/auth/" + path, {
          headers: {
            origin,
            "x-forwarded-for": "127.0.0.1",
            "content-type": "application/json",
            cookie: [...cookies.values()].join("; "),
          },
          ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
        }),
      );
      for (const entry of r.headers.getSetCookie()) {
        const pair = entry.split(";")[0]!;
        cookies.set(pair.split("=")[0]!, pair);
      }
      return r;
    };
    const start = await send("sign-in/social", {
      provider: "discord",
      callbackURL: "/pt-BR/dashboard",
    });
    const target = new URL(((await start.json()) as { url: string }).url);
    const state = target.searchParams.get("state");
    expect(state).toBeTruthy();
    const callback = await send(
      "callback/discord?" + new URLSearchParams({ code: "mock-authorization", state: state! }),
    );
    expect(callback.headers.get("location")).toContain("/pt-BR/dashboard");
    expect(db.account[0]?.accountId).toBe(discordId);
    expect(db.account[0]?.accessToken === accessToken).toBe(false);
    const session = await send("get-session");
    expect(await session.json()).toMatchObject({ user: { email: discordId + "@discord.invalid" } });
    const headers = new Headers({ cookie: [...cookies.values()].join("; ") });
    const token = await auth.api.getAccessToken({
      headers,
      body: { accountId: db.account[0]!.id },
    });
    expect(token.accessToken === accessToken).toBe(true);
    expect((await send("sign-out", {})).ok).toBe(true);
    expect(await auth.api.getSession({ headers })).toBeNull();
  } finally {
    globalThis.fetch = original;
    await pool.end();
  }
});
