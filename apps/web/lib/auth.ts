import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { z } from "zod";

const config = z.object({
  BETTER_AUTH_URL: z.url().refine((value) => {
    const url = new URL(value);
    return url.origin === value && (url.protocol === "https:" || url.hostname === "localhost");
  }),
  BETTER_AUTH_SECRET: z.string().min(32),
  DISCORD_CLIENT_SECRET: z.string().min(20),
  DISCORD_CLIENT_ID: z.string().regex(/^\d{17,20}$/),
  WEB_DATABASE_URL: z.url(),
  WEB_CERT_BASE64: z.string().optional(),
});
export function createBackend(env: NodeJS.ProcessEnv) {
  const c = config.parse(env);
  const url = new URL(c.WEB_DATABASE_URL);
  const test =
    url.hostname === "127.0.0.1" && url.pathname === "/fernn_test" && url.username === "fernn_test";
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.password ||
    url.search ||
    url.hash ||
    (!test &&
      (url.pathname !== "/fernn_dev" || url.username !== "fernn_dev_web" || !c.WEB_CERT_BASE64))
  )
    throw Error("WEB_DATABASE_URL");
  const cert = Buffer.from(c.WEB_CERT_BASE64 ?? "", "base64").toString();
  const pool = new Pool({
    host: url.hostname,
    port: Number(url.port || 5432),
    database: url.pathname.slice(1),
    user: url.username,
    password: decodeURIComponent(url.password),
    ssl: test ? false : { ca: cert, cert, key: cert, rejectUnauthorized: true },
    options: "-c search_path=web",
    max: 5,
    connectionTimeoutMillis: 5000,
    statement_timeout: 8000,
    application_name: "fernn-web",
  });
  pool.on("error", () => console.error("web.pool.error"));
  const options = {
    baseURL: c.BETTER_AUTH_URL,
    secret: c.BETTER_AUTH_SECRET,
    database: pool,
    socialProviders: {
      discord: {
        clientId: c.DISCORD_CLIENT_ID,
        clientSecret: c.DISCORD_CLIENT_SECRET,
        disableDefaultScope: true,
        scope: ["identify", "guilds"],
        prompt: "consent" as const,
        mapProfileToUser: (profile: { id: string }) => ({ email: profile.id + "@discord.invalid" }),
      },
    },
    account: { encryptOAuthTokens: true, accountLinking: { enabled: false } },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 12 },
    rateLimit: { enabled: true, window: 60, max: 60 },
    advanced: { useSecureCookies: c.BETTER_AUTH_URL.startsWith("https:") },
  };
  return { auth: betterAuth(options), pool, options };
}
let shared: ReturnType<typeof createBackend> | undefined;
export function backend() {
  return (shared ??= createBackend(process.env));
}
