import { createServer } from "node:http";
import { once } from "node:events";
import { spawnSync } from "node:child_process";
import { REST } from "discord.js";
import { expect, it, vi } from "vitest";
import { manage } from "../../src/cli/manage.ts";

it("exercita o REST do discord.js em um servidor HTTP local, inclusive rate limit", async () => {
  const requests: string[] = [];
  const appId = "123456789123456789";
  const guildId = "234567891234567890";
  const old = { id: "100", application_id: appId, guild_id: guildId, name: "old", type: 1 };
  const globalPath = `/api/v10/applications/${appId}/commands`;
  const guildPath = `/api/v10/applications/${appId}/guilds/${guildId}/commands`;
  const published: Record<string, unknown>[] = [];
  let removed = false;
  const server = createServer((req, res) => {
    const route = new URL(req.url ?? "/", "http://localhost").pathname;
    const key = `${req.method} ${route}`;
    requests.push(key);
    res.setHeader("Content-Type", "application/json");
    if (req.headers.authorization !== "Bot test") {
      res.writeHead(401).end("{}");
      return;
    }
    if (requests.length === 1) {
      res
        .writeHead(429, { "retry-after": "0.01", "x-ratelimit-reset-after": "0.01", via: "local" })
        .end(JSON.stringify({ retry_after: 0.01, global: false }));
      return;
    }
    if (route === "/api/v10/applications/@me") res.end(JSON.stringify({ id: appId }));
    else if (route === "/api/v10/users/@me/guilds") res.end(JSON.stringify([{ id: guildId }]));
    else if (key === "GET " + globalPath) res.end(JSON.stringify(published));
    else if (key === "GET " + guildPath) res.end(JSON.stringify(removed ? [] : [old]));
    else if (key === "DELETE " + guildPath + "/100") {
      removed = true;
      res.removeHeader("Content-Type");
      res.writeHead(204).end();
    } else if (key === "POST " + globalPath) {
      let text = "";
      req.setEncoding("utf8");
      req.on("data", (chunk: string) => {
        text += chunk;
      });
      req.on("end", () => {
        const command = {
          ...(JSON.parse(text) as Record<string, unknown>),
          id: String(published.length + 101),
          application_id: appId,
        };
        published.push(command);
        res.end(JSON.stringify(command));
      });
    } else res.writeHead(404).end("{}");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Sem porta HTTP local");
  const rest = new REST({
    api: `http://127.0.0.1:${address.port}/api`,
    version: "10",
    retries: 0,
    timeout: 2000,
  }).setToken("test");
  try {
    await manage(
      rest,
      { appId, guildId, token: "test" },
      ["sync", "--apply", appId],
      vi.fn(),
      vi.fn(),
    );
    expect(requests.slice(0, 2)).toEqual([
      "GET /api/v10/applications/@me",
      "GET /api/v10/applications/@me",
    ]);
    expect(requests.filter((r) => !r.startsWith("GET"))).toEqual([
      "DELETE " + guildPath + "/100",
      ...published.map(() => "POST " + globalPath),
    ]);
    expect(published).toHaveLength(33);
    expect(published[0]).toMatchObject({ name: "ping", contexts: [0] });
  } finally {
    rest.clearHashSweeper();
    rest.clearHandlerSweeper();
    server.close();
    server.closeAllConnections();
  }
});

// O teste deve aguardar o limite do processo filho mesmo com os outros arquivos em paralelo.
const startupTimeout = 10000;
it.each(["src/index.ts", "src/cli/commands.ts"])(
  "recusa iniciar %s sem configuração",
  (file) => {
    const proc = spawnSync(process.execPath, [file, "list"], {
      encoding: "utf8",
      env: { ...process.env, DISCORD_TOKEN: "", DISCORD_CLIENT_ID: "", DISCORD_GUILD_ID: "" },
      timeout: startupTimeout,
    });
    expect(proc.error).toBeUndefined();
    expect(proc.status).toBe(1);
    expect(proc.stdout).toContain("DISCORD_TOKEN");
  },
  startupTimeout + 2000,
);
