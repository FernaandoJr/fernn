import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
const dir = mkdtempSync(resolve(tmpdir(), "fernn-"));
execFileSync("tar", ["xzf", "runtime.tar.gz", "-C", dir]);
process.env.NODE_ENV = "production";
process.env.HOSTNAME = process.env.CI ? "127.0.0.1" : "0.0.0.0";
process.env.PORT = process.env.CI ? "3000" : "80";
await import(pathToFileURL(resolve(dir, "runtime/apps/web/server.js")).href);

if (!process.env.CI) {
  let previous = "";
  async function probe() {
    let status = "unreachable";
    try {
      const response = await fetch("http://127.0.0.1:80/api/health", {
        signal: AbortSignal.timeout(8000),
      });
      /** @type {unknown} */
      const data = await response.json();
      if (data && typeof data === "object" && "database" in data && "bot" in data) {
        status = !data.database
          ? "database.unavailable"
          : !data.bot
            ? "bot.unavailable"
            : response.ok
              ? "online"
              : "unavailable";
      }
    } catch {}
    if (status !== previous) {
      console.log(JSON.stringify({ event: "web.health", status, time: new Date().toISOString() }));
      previous = status;
    }
  }
  setTimeout(() => {
    void probe();
  }, 5000).unref();
  setInterval(() => {
    void probe();
  }, 60000).unref();
}
