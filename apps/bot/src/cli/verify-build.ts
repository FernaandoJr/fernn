import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { migrationsFolder } from "@fernn/database/migrations";

import { commands } from "../commands/registry.ts";
import { theme } from "../ui/components.ts";
import { emojiImage } from "../ui/emojis.ts";
import "../database/session.ts";

// Exercise the packaged modules without starting the gateway or a pool.
const read = (path: string) => readFileSync(new URL("../../assets/" + path, import.meta.url));
assert.ok(commands.payload.some((item) => item.name === "ping"));
for (const { emoji } of Object.values(theme)) {
  emojiImage(read("emojis/" + emoji + ".png"));
}
assert.ok(read("fonts/Outfit.ttf").length > 0);
const migrations = readMigrationFiles({ migrationsFolder });
assert.ok(migrations.length > 0);
console.log(
  "Bot verificado com",
  commands.payload.length,
  "comandos e",
  migrations.length,
  "migrações.",
);
