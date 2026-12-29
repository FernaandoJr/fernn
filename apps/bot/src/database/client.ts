import * as postgres from "@fernn/database/client";
import { i18n } from "../i18n/index.ts";
import { failure, SetupError, type Log } from "../log.ts";
function localized<T>(read: () => T) {
  try {
    return read();
  } catch (error) {
    if (error instanceof postgres.DatabaseSettingError)
      throw new SetupError(i18n.t("invalidSetting", { setting: error.message }));
    throw error;
  }
}
export const connectionOptions = (...args: Parameters<typeof postgres.connectionOptions>) =>
  localized(() => postgres.connectionOptions(...args));
export const fileOptions = (...args: Parameters<typeof postgres.fileOptions>) =>
  localized(() => postgres.fileOptions(...args));
export function connect(options: Parameters<typeof postgres.connect>[0], log: Log) {
  return postgres.connect(options, (error) => log("database.pool_error", failure(error)));
}
