import { Locale } from "discord.js";
import { sql } from "drizzle-orm";
import { check, pgTable, pgEnum, text, timestamp } from "drizzle-orm/pg-core";
import type { Language } from "../i18n/index.ts";

export const language = pgEnum("language", [
  Locale.PortugueseBR,
  Locale.EnglishUS,
  Locale.SpanishES,
] as const satisfies readonly Language[]);
const instant = (name: string) => timestamp(name, { withTimezone: true });

export const guilds = pgTable(
  "guilds",
  {
    id: text("id").primaryKey(),
    joinedAt: instant("joined_at").notNull().defaultNow(),
    leftAt: instant("left_at"),
  },
  (t) => [check("guild_id_valid", sql`${t.id} ~ '^[1-9][0-9]{16,19}$'`)],
);

export const guildSettings = pgTable("guild_settings", {
  guildId: text("guild_id")
    .primaryKey()
    .references(() => guilds.id, { onDelete: "cascade" }),
  language: language("language"),
  updatedAt: instant("updated_at").defaultNow().notNull(),
});

export const userSettings = pgTable(
  "user_settings",
  {
    userId: text("user_id").primaryKey(),
    language: language("language").notNull(),
    updatedAt: instant("updated_at").defaultNow().notNull(),
  },
  (t) => [check("user_id_valid", sql`${t.userId} ~ '^[1-9][0-9]{16,19}$'`)],
);
