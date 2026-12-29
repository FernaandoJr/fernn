// Loaded only by the disposable CI server through node --import, outside the package.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
if (
  process.env.CI !== "true" ||
  !(
    (process.env.WEB_DATABASE_URL ===
      "postgresql://fernn_test:test_only@127.0.0.1:5432/fernn_test" &&
      process.env.BETTER_AUTH_URL === "http://localhost:3000") ||
    (process.env.WEB_DATABASE_URL ===
      "postgresql://fernn_test:test_only@127.0.0.1:55432/fernn_test" &&
      process.env.BETTER_AUTH_URL === "http://localhost:3100")
  ) ||
  process.env.DISCORD_CLIENT_ID !== "123456789012345678" ||
  process.env.DISCORD_CLIENT_SECRET !== "example-only-test-discord-value" ||
  process.env.DISCORD_TOKEN
)
  throw Error("Expected isolated CI environment");

const token = randomBytes(32).toString("hex");
const alternate = randomBytes(32).toString("hex");
const network = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.href === "https://files.squarecloud.dev/ci-preview")
    return new Response(readFileSync(new URL("../../public/vale.webp", import.meta.url)));
  if (url.origin !== "https://discord.com") return network(input, init);
  const request = new Request(input, init);
  const path = decodeURIComponent(url.pathname);
  if (path === "/api/oauth2/token") {
    const form = new URLSearchParams(await request.text());
    const second = form.get("code") === "ci-second-account";
    if (!second && form.get("code") !== "ci-discord-consent")
      return new Response(null, { status: 400 });
    return Response.json({
      access_token: second ? alternate : token,
      token_type: "Bearer",
      scope: "identify guilds",
      expires_in: 3600,
    });
  }
  const second = request.headers.get("authorization") === "Bearer " + alternate;
  if (!second && request.headers.get("authorization") !== "Bearer " + token)
    return new Response(null, { status: 401 });
  if (path === "/api/users/@me")
    return Response.json({
      id: second ? "734567890123456789" : "234567890123456789",
      username: second ? "Other test" : "Fernn Test",
      avatar: null,
      discriminator: "0",
      verified: false,
    });
  if (path === "/api/v10/users/@me/guilds")
    return Response.json([
      { id: "323456789012345678", name: "Invite only", permissions: "32", owner: false },
      { id: "423456789012345678", name: "No access", permissions: "0", owner: false },
      { id: "523456789012345678", name: "Installed", permissions: "0", owner: false },
      ...(second
        ? Array.from({ length: 6 }, (_, index) => ({
            id: `82345678901234567${index}`,
            name: `Community ${index + 1}`,
            permissions: "32",
            owner: false,
          }))
        : []),
    ]);
  throw Error("Unexpected Discord request");
};
