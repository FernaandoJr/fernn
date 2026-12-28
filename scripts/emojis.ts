import { readConfig } from "../src/config.ts";
import { createApi } from "../src/discord/api.ts";
import { i18n } from "../src/i18n/index.ts";
import { failure, log, SetupError } from "../src/log.ts";
import { provisionEmojis } from "../src/ui/emojis.ts";

try {
  const config = readConfig(process.env);
  const args = process.argv.slice(2);
  const apply = args.length === 2 && args[0] === "--apply" && args[1] === config.appId;
  if (args.length && !apply) throw new SetupError(i18n.t("invalidConfirmation"));
  await provisionEmojis(createApi(config.token), config.appId, apply, log);
} catch (error) {
  log("emojis.failed", failure(error));
  process.exitCode = 1;
}
