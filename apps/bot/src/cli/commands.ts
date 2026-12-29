import { mkdir, writeFile } from "node:fs/promises";
import { readConfig } from "../config.ts";
import { createApi } from "../discord/api.ts";
import { failure, log } from "../log.ts";
import { manage } from "./manage.ts";

try {
  const config = readConfig(process.env);
  await manage(createApi(config.token), config, process.argv.slice(2), log, async (scopes) => {
    await mkdir(".fernn", { recursive: true, mode: 0o700 });
    const path = `.fernn/commands-${config.appId}-${Date.now()}.json`;
    await writeFile(path, JSON.stringify(scopes, null, 2), { flag: "wx", mode: 0o600 });
    log("commands.backup", { path });
  });
} catch (error) {
  log("commands.failed", failure(error));
  process.exitCode = 1;
}
