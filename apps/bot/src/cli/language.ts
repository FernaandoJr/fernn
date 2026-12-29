import { connect, fileOptions } from "../database/client.ts";
import { repository } from "@fernn/database/repository";
import { languages, i18n } from "../i18n/index.ts";
import { SetupError, log, failure } from "../log.ts";

try {
  const [scope, id, choice, ...extra] = process.argv.slice(2);
  const selected = languages.find((language) => language === choice);
  if (
    !process.env.DATABASE_APP_FILE ||
    extra.length ||
    !id ||
    !/^[1-9]\d{16,19}$/.test(id) ||
    (scope !== "guild" && scope !== "user") ||
    (!selected && choice !== "reset")
  )
    throw new SetupError(i18n.t("invalidSetting", { setting: "db:language" }));
  const options = fileOptions(process.env.DATABASE_APP_FILE, "app");
  if (options.database !== "fernn_dev")
    throw new SetupError(i18n.t("invalidSetting", { setting: "DATABASE_URL" }));
  const { db, close } = connect(options, log);
  try {
    const store = repository(db);
    if (scope === "user") await store.setUserLanguage(id, selected ?? null);
    else if (!(await store.setGuildLanguage(id, selected ?? null)))
      throw new SetupError(i18n.t("invalidSetting", { setting: "guild" }));
    log("database.language_saved", { scope });
  } finally {
    await close();
  }
} catch (error) {
  log("database.language_failed", failure(error));
  process.exitCode = 1;
}
