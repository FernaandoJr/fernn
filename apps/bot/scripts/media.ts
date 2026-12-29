import { migrationsFolder } from "@fernn/database/migrations";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { fileOptions, connect } from "../src/database/client.ts";
import { squareStore } from "../src/media/blob.ts";
import { mediaStore } from "../src/media/store.ts";
import { transfer, verifyLinks } from "../src/media/transfer.ts";
import { log, failure } from "../src/log.ts";

const mode = z.enum(["expand", "plan", "copy", "clear", "verify"]).parse(process.argv[2]);
const options = fileOptions(process.argv[3] ?? "", mode === "expand" ? "migrate" : "app");
if (options.database !== "fernn_dev") throw Error("test environment only");
const { db, close } = connect(options, log);
try {
  if (mode === "expand") {
    const root = migrationsFolder;
    const folder = mkdtempSync(join(tmpdir(), "fernn-expand-"));
    mkdirSync(join(folder, "meta"));
    const journal = z
      .looseObject({ entries: z.array(z.looseObject({ idx: z.int(), tag: z.string() })) })
      .parse(JSON.parse(readFileSync(join(root, "meta/_journal.json"), "utf8")));
    journal.entries = journal.entries.filter((row) => row.idx <= 14);
    if (journal.entries.at(-1)?.tag !== "0014_private_media")
      throw Error("invalid migration history");
    for (const { tag } of journal.entries)
      copyFileSync(join(root, tag + ".sql"), join(folder, tag + ".sql"));
    writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify(journal));
    await migrate(db, { migrationsFolder: folder });
    log("media.expanded");
  } else if (mode === "verify") {
    const key = process.env.SQUARE_BLOB_KEY;
    if (!key) throw Error("missing key");
    console.log(JSON.stringify(await verifyLinks(mediaStore(db, squareStore(key), log))));
  } else {
    const columns = await db.execute(
      sql`SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='guild_settings' AND column_name='welcome_banner'`,
    );
    if (!columns.rows.length) throw Error("already contracted");
    const key = process.env.SQUARE_BLOB_KEY;
    const store = mode !== "plan" && key ? mediaStore(db, squareStore(key), log) : undefined;
    console.log(JSON.stringify(await transfer(db, mode, store)));
  }
} catch (err) {
  log("media.transfer_failed", failure(err));
  process.exitCode = 1;
} finally {
  await close();
}
