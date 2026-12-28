import { getTableConfig } from "drizzle-orm/pg-core";
import { PGlite } from "@electric-sql/pglite";
import { Locale } from "discord.js";
import { eq, TransactionRollbackError } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate as migrateMemory } from "drizzle-orm/pglite/migrator";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { it, expect, vi } from "vitest";
import { connect, connectionOptions } from "../../src/database/client.ts";
import { repository } from "../../src/database/repository.ts";
import { guilds, guildSettings, userSettings, language } from "../../src/database/schema.ts";
import { languages } from "../../src/i18n/index.ts";

const migrations = { migrationsFolder: "drizzle/migrations" };
const a = "111111111111111111",
  b = "222222222222222222",
  user = "333333333333333333";
async function verify(db: PgDatabase<PgQueryResultHKT>) {
  const store = repository(db);
  expect(language.enumValues.toSorted()).toEqual(languages.toSorted());
  await store.synchronize([a, a, b]);
  const [original] = await db.select().from(guilds).where(eq(guilds.id, a));
  expect(original?.leftAt).toBeNull();
  expect(await db.select().from(guildSettings)).toHaveLength(2);
  expect(await store.setGuildLanguage(a, Locale.PortugueseBR)).toBe(true);
  expect(await store.setGuildLanguage(b, Locale.SpanishES)).toBe(true);
  expect(await store.setGuildLanguage(user, Locale.EnglishUS)).toBe(false);
  await store.setUserLanguage(user, Locale.PortugueseBR);
  await store.setUserLanguage(user, Locale.EnglishUS);
  await store.synchronize([a, b]);
  expect(await db.select().from(guilds).where(eq(guilds.id, a))).toEqual([original]);
  const restarted = repository(db);
  expect(await restarted.preferences()).toEqual({
    guilds: new Map([
      [a, "pt-BR"],
      [b, "es-ES"],
    ]),
    users: new Map([[user, "en-US"]]),
  });
  await restarted.synchronize([b]);
  expect((await restarted.preferences()).guilds).toEqual(new Map([[b, "es-ES"]]));
  expect((await db.select().from(guilds).where(eq(guilds.id, a)))[0]?.leftAt).toBeInstanceOf(Date);
  await restarted.synchronize([]);
  expect((await restarted.preferences()).guilds.size).toBe(0);
  await restarted.synchronize([a]);
  expect((await restarted.preferences()).guilds.get(a)).toBe("pt-BR");
  await expect(restarted.synchronize([b, "bad"])).rejects.toThrow();
  expect((await restarted.preferences()).guilds.get(a)).toBe("pt-BR");
  await expect(
    db.transaction(async (tx) => {
      await tx.insert(guildSettings).values({ guildId: user });
    }),
  ).rejects.toThrow();
  await restarted.setGuildLanguage(a, null);
  await restarted.setUserLanguage(user, null);
  expect(await restarted.preferences()).toEqual({ guilds: new Map(), users: new Map() });
  expect(await db.select().from(userSettings)).toHaveLength(0);
}
it("vincula as preferências ao servidor e restringe os IDs do Discord", () => {
  expect(getTableConfig(guilds).checks.map((item) => item.name)).toEqual(["guild_id_valid"]);
  expect(getTableConfig(userSettings).checks.map((item) => item.name)).toEqual(["user_id_valid"]);
  const keys = getTableConfig(guildSettings).foreignKeys;
  expect(keys).toHaveLength(1);
  expect(keys[0]?.reference().foreignTable).toBe(guilds);
  expect(keys[0]?.onDelete).toBe("cascade");
});

async function verifyTransaction(db: PgDatabase<PgQueryResultHKT>) {
  await db
    .transaction(async (tx) => {
      await verify(tx);
      tx.rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof TransactionRollbackError)) throw error;
    });
  expect(await db.select().from(guilds)).toHaveLength(0);
}
it("aplica migrações duas vezes e persiste preferências isoladas após reinício", async () => {
  const client = new PGlite();
  try {
    const db = drizzle(client);
    await migrateMemory(db, migrations);
    await migrateMemory(db, migrations);
    await verifyTransaction(db);
  } finally {
    await client.close();
  }
}, 30000);

if (process.env.TEST_DATABASE_URL || process.env.GITHUB_ACTIONS) {
  it("valida as mesmas migrações e consultas no PostgreSQL do CI", async () => {
    const { db, close } = connect(
      connectionOptions(process.env.TEST_DATABASE_URL ?? "", "test"),
      vi.fn(),
    );
    try {
      await migrate(db, migrations);
      await migrate(db, migrations);
      await verifyTransaction(db);
    } finally {
      await close();
    }
  }, 30000);
}
