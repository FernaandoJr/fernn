import { migrationsFolder } from "@fernn/database/migrations";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { connect, fileOptions } from "../database/client.ts";
import { failure, log, SetupError } from "../log.ts";
import { i18n } from "../i18n/index.ts";

try {
  const [file, ...extra] = process.argv.slice(2);
  if (!file || extra.length)
    throw new SetupError(i18n.t("invalidSetting", { setting: "DATABASE_MIGRATION_FILE" }));
  const { db, close } = connect(fileOptions(file, "migrate"), log);
  try {
    const result = await db.execute(sql`select current_database() as name,current_user as role`);
    const row = result.rows[0];
    if (row?.name !== "fernn_dev" || row.role !== "fernn_dev_migrate")
      throw new SetupError(i18n.t("invalidSetting", { setting: "DATABASE_URL" }));
    await migrate(db, { migrationsFolder });
    log("database.migrated", { database: "fernn_dev" });
  } finally {
    await close();
  }
} catch (error) {
  log("database.migration_failed", failure(error));
  process.exitCode = 1;
}
