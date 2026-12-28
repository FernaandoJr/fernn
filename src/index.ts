import { readConfig } from "./config.ts";
import { createClient } from "./discord/client.ts";
import { lifecycle } from "./discord/lifecycle.ts";
import { createApi, verifyIdentity } from "./discord/api.ts";
import { failure, log } from "./log.ts";

try {
  const config = readConfig(process.env);
  const api = createApi(config.token);
  const bot = lifecycle(createClient(log, config.developerIds), log);
  const shutdown = () => {
    void bot.stop().catch(() => {
      process.exitCode = 1;
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  await bot.start(config, () => verifyIdentity(api, config.appId));
} catch (error) {
  log("client.start_failed", failure(error));
  process.exitCode = 1;
}
