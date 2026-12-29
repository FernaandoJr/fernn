import { migrationsFolder } from "@fernn/database/migrations";
import { fakeMedia, fixtureImage } from "../media-fixture.ts";
import { mediaAssets } from "@fernn/database/schema";
import { rankStore } from "../../src/database/rank.ts";
import { defaultStyle } from "../../src/ui/rank-art.ts";
import { xpStore } from "../../src/database/xp.ts";
import { levelDefaults } from "../../src/discord/levels.ts";
import { strikeStore } from "../../src/database/strikes.ts";
import { policy } from "../../src/discord/policy.ts";
import { raidStore } from "../../src/database/raids.ts";
import { defaults } from "../../src/discord/filters.ts";
import { iconStore } from "../../src/database/icons.ts";
import { auditStore } from "../../src/database/audit.ts";
import { roomStore } from "../../src/database/rooms.ts";
import { automationStore } from "../../src/database/automation.ts";
import { moderationStore, type RecordAction } from "../../src/database/moderation.ts";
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
import { repository } from "@fernn/database/repository";
import {
  strikes,
  auditEvents,
  voiceRooms,
  reactionGrants,
  cases,
  guilds,
  guildSettings,
  userSettings,
  language,
} from "@fernn/database/schema";
import { languages } from "../../src/i18n/index.ts";

const migrations = { migrationsFolder };
const a = "111111111111111111",
  b = "222222222222222222",
  user = "333333333333333333";
async function verify(db: PgDatabase<PgQueryResultHKT>) {
  const store = repository(db);
  expect(language.enumValues.toSorted()).toEqual(languages.toSorted());
  await store.synchronize([a, a, b]);
  const { media } = fakeMedia(db);
  const automation = automationStore(db, media);
  const snapshot = await automation.read(a);
  expect(snapshot).toEqual({ revision: 0, automation: {}, logChannelId: null });
  expect(await automation.read(a)).toBe(snapshot);
  const setup = { humans: [user], welcome: { text: "{user}", image: "", channel: b } };
  expect(await automation.save(a, 0, setup)).toBe(true);
  expect(await automation.save(a, 0, {})).toBe(false);
  expect((await automation.read(a))?.automation).toEqual(setup);
  expect((await automationStore(db).read(a))?.revision).toBe(1);
  expect((await automation.read(b))?.automation).toEqual({});
  expect(await automation.save(a, 1, {})).toBe(true);
  const bytes = await fixtureImage("red");
  const uploaded = { ...setup.welcome, image: "attachment://banner.png" };
  expect(await automation.save(a, 2, { welcome: uploaded }, { kind: "welcome", bytes })).toBe(true);
  expect(await automationStore(db, media).banner(a, "welcome", 3)).toEqual(bytes);
  expect(await automation.banner(b, "welcome", 0)).toBeNull();
  expect(await automation.banner(a, "welcome", 2)).toBeUndefined();
  const second = await fixtureImage("blue");
  expect(
    await automation.save(
      a,
      3,
      { welcome: uploaded, farewell: { ...uploaded, reasons: ["kick", "ban"] } },
      { kind: "farewell", bytes: second },
    ),
  ).toBe(true);
  expect(await automation.save(a, 3, {})).toBe(false);
  expect(await automation.banner(a, "welcome", 4)).toEqual(bytes);
  expect(await automation.banner(a, "farewell", 4)).toEqual(second);
  expect((await automationStore(db).read(a))?.automation.farewell?.reasons).toEqual([
    "kick",
    "ban",
  ]);
  expect(await automation.save(a, 4, { welcome: setup.welcome })).toBe(true);
  expect(await automation.banner(a, "welcome", 5)).toBeNull();
  expect(await automation.banner(a, "farewell", 5)).toBeNull();
  const grant = { guildId: a, userId: user, messageId: b, roleId: user };
  await automation.grants.add(grant);
  await automation.grants.add(grant);
  expect(await automation.grants.take({ ...grant, guildId: b })).toBe(false);
  expect(await automationStore(db).grants.take(grant)).toBe(true);
  expect(await automation.grants.take(grant)).toBe(false);
  await automation.grants.add(grant);
  await automation.grants.clear(a, b);
  expect(await automation.grants.take(grant)).toBe(false);
  await automation.grants.add(grant);
  await automation.grants.forget(a, user, [b]);
  expect(await automation.grants.take(grant)).toBe(true);
  await automation.grants.add(grant);
  await automation.grants.forget(a, user, [user]);
  expect(await automation.grants.take(grant)).toBe(false);
  await automation.grants.add(grant);
  await automation.grants.forget(a, user);
  expect(await automation.grants.take(grant)).toBe(false);
  const rooms = roomStore(db);
  const room = {
    guildId: a,
    channelId: user,
    hubId: b,
    ownerId: user,
    access: { locked: false, allow: [], deny: [] },
  };
  await rooms.add(room);
  expect(await rooms.get(b, user)).toBeUndefined();
  expect(await rooms.update({ ...room, guildId: b })).toBe(false);
  const changed = { ...room, ownerId: b, access: { locked: true, allow: [a], deny: [user] } };
  expect(await rooms.update(changed)).toBe(true);
  expect(await roomStore(db).list(a)).toEqual([changed]);
  await rooms.remove(b, user);
  expect(await rooms.get(a, user)).toEqual(changed);
  await rooms.remove(a, user);
  expect(await rooms.list(a)).toEqual([]);
  await expect(
    db.transaction(async (tx) => roomStore(tx).add({ ...room, channelId: b })),
  ).rejects.toThrow();
  await verifyIcons(db);
  await verifyAudit(db);
  await verifyModeration(db);
  await verifyProtection(db);
  await verifyRaids(db);
  await verifyStrikes(db);
  await verifyLevels(db);
  await verifyCards(db);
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
  expect(getTableConfig(voiceRooms).foreignKeys[0]?.reference().foreignTable).toBe(guilds);
  expect(getTableConfig(auditEvents).primaryKeys[0]?.columns.map((c) => c.name)).toEqual([
    "guild_id",
    "id",
  ]);
  const grants = getTableConfig(reactionGrants);
  expect(grants.foreignKeys[0]?.reference().foreignTable).toBe(guilds);
  expect(grants.foreignKeys[0]?.onDelete).toBe("cascade");
  expect(grants.primaryKeys[0]?.columns.map((c) => c.name)).toEqual([
    "guild_id",
    "message_id",
    "user_id",
    "role_id",
  ]);
  const audit = getTableConfig(cases);
  expect(audit.foreignKeys[0]?.reference().foreignTable).toBe(guilds);
  expect(audit.checks.map((c) => c.name)).toContain("case_ids_valid");
  expect(audit.indexes.find((x) => x.config.name === "moderation_active_lock")?.config.unique).toBe(
    true,
  );
  const keys = getTableConfig(guildSettings).foreignKeys;
  expect(keys).toHaveLength(3);
  expect(keys.slice(1).map((k) => k.reference().foreignTable)).toEqual([mediaAssets, mediaAssets]);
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

async function verifyModeration(db: PgDatabase<PgQueryResultHKT>) {
  const audit = moderationStore(db);
  expect(await audit.logChannel(a)).toBeNull();
  expect(await audit.setLogChannel(a, user)).toBe(true);
  expect(await audit.logChannel(a)).toBe(user);
  expect(await audit.logChannel(b)).toBeNull();
  expect(await audit.setLogChannel(a, null)).toBe(true);
  const base: RecordAction = {
    id: "111111111111111101",
    guildId: a,
    moderatorId: b,
    targetId: user,
    reason: "teste",
    action: "warn",
    detail: null,
    seconds: null,
  };
  const cutoff = new Date(Date.now() + 60000);
  const record = async (
    entry: RecordAction,
    status: "done" | "failed" = "done",
    until = cutoff,
  ) => {
    expect(await audit.begin(entry)).toBe(true);
    return audit.finish(entry, status, until);
  };
  await record(base);
  expect(await audit.begin(base)).toBe(false);
  await record({ ...base, id: "111111111111111102" });
  await record({ ...base, id: "111111111111111103", guildId: b });
  await record({ ...base, id: "111111111111111104" }, "failed");
  expect(await audit.history(a, user, 1, true)).toHaveLength(2);
  const revoke = {
    ...base,
    id: "111111111111111105",
    action: "clearwarnings" as const,
    detail: base.id,
  };
  expect((await record(revoke)).detail).toBe("1");
  expect(await audit.history(a, user, 1, true)).toHaveLength(1);
  expect(
    (await record({ ...revoke, id: "111111111111111106", detail: null }, "done", new Date(0)))
      .detail,
  ).toBe("0");
  expect((await record({ ...revoke, id: "111111111111111107", detail: null })).detail).toBe("1");
  expect(await audit.history(a, user, 1, true)).toHaveLength(0);
  expect(await audit.history(b, user, 1, true)).toHaveLength(1);
  expect(await audit.history(a, null, 1, false)).toHaveLength(5);
  expect(
    (await audit.history(a, user, 2, false)).find((row) => row.id === base.id)?.reversedBy,
  ).toBe(revoke.id);
  const lock = { ...base, id: "111111111111111108", action: "lock" as const, detail: "allow" };
  await record(lock);
  expect((await audit.locked(a, user))?.detail).toBe("allow");
  expect(await audit.locked(b, user)).toBeUndefined();
  const unlock = { ...base, id: "111111111111111109", action: "unlock" as const };
  await record(unlock);
  expect(await audit.locked(a, user)).toBeUndefined();
  await expect(audit.finish(unlock, "done", cutoff)).rejects.toThrow();
  for (const [action, id] of [
    ["ban", "111111111111111110"],
    ["unban", "111111111111111111"],
    ["timeout", "111111111111111112"],
    ["untimeout", "111111111111111113"],
  ] as const)
    await record({ ...base, id, action });
  const recent = await audit.history(a, user, 1, false);
  expect(recent.find((item) => item.action === "ban")?.reversedBy).toBe("111111111111111111");
  expect(recent.find((item) => item.action === "timeout")?.reversedBy).toBe("111111111111111113");
}

async function verifyAudit(db: PgDatabase<PgQueryResultHKT>) {
  const audit = auditStore(db);
  const event = {
    guildId: a,
    id: "discord:1",
    group: "moderation",
    action: "ban",
    actorId: user,
    targetId: b,
    body: "test",
    createdAt: new Date(),
  };
  const filters = { days: 365, page: 1, action: null, user: null };
  expect(await audit.insert(event)).toBe(true);
  expect(await audit.insert(event)).toBe(false);
  expect(await audit.insert({ ...event, guildId: b })).toBe(true);
  expect(await auditStore(db).search(a, { ...filters, user })).toEqual([event]);
  expect(await audit.search(a, { ...filters, user: b })).toEqual([event]);
  expect(await audit.search(a, { ...filters, user: a })).toEqual([]);
  expect(await audit.search(a, { ...filters, action: "kick" })).toEqual([]);
  const old = new Date(Date.now() - 12 * 86400000);
  for (let i = 2; i < 7; i++) await audit.insert({ ...event, id: "discord:" + i, createdAt: old });
  expect(await audit.search(a, { ...filters, days: 1 })).toEqual([event]);
  expect(await audit.search(a, { ...filters, page: 2 })).toHaveLength(2);
  await db
    .update(guildSettings)
    .set({ automation: { events: { groups: [], channel: "", retentionDays: 7 } } })
    .where(eq(guildSettings.guildId, a));
  expect(await audit.search(a, filters)).toEqual([event]);
  await audit.purge(a);
  expect(await db.select().from(auditEvents)).toHaveLength(2);
  await audit.insert({
    ...event,
    guildId: b,
    id: "expired",
    createdAt: new Date(Date.now() - 32 * 86400000),
  });
  await audit.purge();
  expect(await db.select().from(auditEvents)).toHaveLength(2);
}

async function verifyIcons(db: PgDatabase<PgQueryResultHKT>) {
  const { media } = fakeMedia(db);
  const store = iconStore(db, media);
  const initial = await store.read(a);
  expect(initial.state.items).toEqual([]);
  const icon = { id: "a", name: "A", format: "png" as const };
  const state = { ...initial.state, items: [icon] };
  const past = new Date(Date.now() - 60000);
  const bytes = await fixtureImage("green");
  const saved = await store.write(initial, state, past, { id: icon.id, bytes });
  expect(saved).toBeDefined();
  expect(await store.write(initial, state, null)).toBeUndefined();
  expect(await store.file(b, icon.id)).toBeUndefined();
  expect(await store.file(a, icon.id)).toEqual(bytes);
  expect(await iconStore(db).read(a)).toEqual(saved);
  expect(await store.due()).toEqual([saved]);
  const claim = await store.write(
    saved!,
    { ...state, original: "png" },
    past,
    { id: "original", bytes },
    "claim",
  );
  expect(claim).toBeDefined();
  expect(await store.due()).toEqual([]);
  expect(await store.write(saved!, state, null, undefined, "claim")).toBeUndefined();
  expect(await store.write(claim!, state, null)).toBeUndefined();
  expect(await store.file(a, "original")).toEqual(bytes);
  const finished = await store.write(
    claim!,
    state,
    null,
    { id: "original", bytes: null },
    "finish",
  );
  expect(await store.file(a, "original")).toBeUndefined();
  expect(finished?.lockedUntil).toBeNull();
  await expect(
    store.write(finished!, state, null, { id: "bad", bytes: Buffer.alloc(0) }),
  ).rejects.toThrow();
  expect(await store.read(a)).toEqual(finished);
  await store.write(finished!, initial.state, null, { id: "a", bytes: null });
  expect(await store.file(a, "a")).toBeUndefined();
}

async function verifyProtection(db: PgDatabase<PgQueryResultHKT>) {
  const config = automationStore(db);
  const initial = (await config.read(a))!;
  const protection = {
    ...defaults(),
    mode: "simulate" as const,
    filters: ["flood" as const],
    roles: [user],
    words: ["example"],
  };
  const next = { ...initial.automation, protection };
  expect(await config.save(a, initial.revision, next)).toBe(true);
  const loaded = (await config.read(a))!;
  expect((await automationStore(db).read(a))?.automation).toEqual(next);
  expect((await config.read(b))?.automation.protection).toBeUndefined();
  expect(await moderationStore(db).setLogChannel(a, user)).toBe(true);
  config.invalidate(a);
  expect((await config.read(a))?.logChannelId).toBe(user);
  expect(await config.save(a, loaded.revision, next)).toBe(false);
}

async function verifyRaids(db: PgDatabase<PgQueryResultHKT>) {
  const store = raidStore(db);
  const row = await store.open(a, new Date(Date.now() - 60000));
  expect(row).toBeDefined();
  expect(await store.open(a, new Date())).toBeUndefined();
  expect(await store.get(b)).toBeUndefined();
  expect(await store.save({ ...row!, guildId: b })).toBe(false);
  const locked = { ...row!, locks: [{ channel: user, previous: "allow" as const }] };
  expect(await store.save(locked)).toBe(true);
  expect(await raidStore(db).get(a)).toEqual(locked);
  expect(await store.due()).toEqual([{ id: row!.id, guildId: a }]);
  expect(await store.save({ ...locked, retryAt: new Date(Date.now() + 60000) })).toBe(true);
  expect(await store.due()).toEqual([]);
  expect(await store.close({ ...locked, id: "stale" })).toBe(false);
  expect(await store.close(locked)).toBe(true);
  const next = await store.open(a, new Date(Date.now() + 60000));
  expect(next?.id).not.toBe(locked.id);
  expect(await store.close(locked)).toBe(false);
  expect(await store.due()).toEqual([]);
  expect(await store.close(next!)).toBe(true);
}

async function verifyStrikes(db: PgDatabase<PgQueryResultHKT>) {
  const config = automationStore(db);
  const snapshot = (await config.read(a))!;
  const progression = policy();
  progression.mode = "simulate";
  expect(await config.save(a, snapshot.revision, { ...snapshot.automation, progression })).toBe(
    true,
  );
  const { automation, revision } = (await automationStore(db).read(a))!;
  expect(automation.progression).toEqual(progression);
  const store = strikeStore(db);
  const now = Date.now();
  const entry = {
    id: "888888888888888888",
    guildId: a,
    targetId: user,
    simulated: false,
    createdAt: new Date(now - 240000),
    expiresAt: new Date(now + 86400000),
  };
  expect(await store.reserve(entry, revision - 1)).toBeUndefined();
  expect(await store.reserve(entry, revision)).toBe(1);
  expect(await store.reserve({ ...entry, id: "777777777777777777" }, revision)).toBeUndefined();
  expect(await store.reserve({ ...entry, createdAt: new Date(now) }, revision)).toBeUndefined();
  expect(
    await store.reserve({ ...entry, id: "777777777777777777", simulated: true }, revision),
  ).toBe(1);
  expect(
    await strikeStore(db).reserve(
      { ...entry, id: "666666666666666666", createdAt: new Date(now - 180000) },
      revision,
    ),
  ).toBe(2);
  const moderation = moderationStore(db);
  const action: RecordAction = {
    guildId: a,
    id: entry.id,
    targetId: user,
    moderatorId: b,
    reason: "test",
    action: "warn",
    detail: "automod",
    seconds: null,
    expiresAt: entry.expiresAt,
  };
  const cutoff = new Date(now + 60000);
  for (const warn of [action, { ...action, id: "555555555555555555", expiresAt: new Date(0) }]) {
    expect(await moderation.begin(warn)).toBe(true);
    await moderation.finish(warn, "done", cutoff);
  }
  expect((await moderation.history(a, user, 1, true)).map((x) => x.id)).toEqual([entry.id]);
  const clear: RecordAction = {
    ...action,
    id: "444444444444444444",
    action: "clearwarnings",
    detail: null,
    expiresAt: null,
  };
  expect(await moderation.begin(clear)).toBe(true);
  expect((await moderation.finish(clear, "done", cutoff)).detail).toBe("1");
  expect(await moderation.history(a, user, 1, true)).toHaveLength(0);
  expect(
    (await moderation.history(a, user, 1, false)).some((x) => x.expiresAt?.getTime() === 0),
  ).toBe(true);
  await db
    .insert(strikes)
    .values({ ...entry, id: "333333333333333333", expiresAt: new Date(now - 120000) });
  expect(
    await store.reserve({ ...entry, id: "222222222222222222", createdAt: new Date(now) }, revision),
  ).toBe(2);
  await store.purge();
  expect(await db.select().from(strikes)).toHaveLength(4);
  await auditStore(db).insert({
    guildId: a,
    id: "automod:test",
    action: "automod",
    group: "moderation",
    actorId: null,
    targetId: user,
    body: "test",
    createdAt: new Date(now),
  });
  const stats = await store.stats(a, 7);
  expect(stats.events).toEqual([{ action: "automod", total: 1 }]);
  expect(stats.active).toContainEqual({ simulated: false, total: 2, members: 1 });
  expect(stats.active).toContainEqual({ simulated: true, total: 1, members: 1 });
  expect(stats.actions).toEqual([{ action: "warn", total: 2 }]);
  expect(await store.stats(b, 30)).toEqual({ events: [], active: [], actions: [] });
}

async function verifyLevels(db: PgDatabase<PgQueryResultHKT>) {
  const xp = xpStore(db);
  const before = (await automationStore(db).read(a))!;
  const levels = { ...levelDefaults(), enabled: true, message: 45, daily: 100 };
  expect(await xp.configure(a, before, levels)).toBe(true);
  expect(await xp.configure(a, before, levels)).toBe(false);
  const snapshot = (await automationStore(db).read(a))!;
  const rev = snapshot.revision;
  expect(snapshot.automation).toEqual({ ...before.automation, levels });
  const time = Date.UTC(2026, 10, 2, 10);
  const chat = { source: "chat" as const, time };
  expect(await xp.credit(b, user, rev, chat)).toBeUndefined();
  expect(await xp.credit(a, user, before.revision, chat)).toBeUndefined();
  expect((await xp.credit(a, user, rev, chat))?.total).toBe(45);
  expect(await xp.credit(a, user, rev, chat)).toBeUndefined();
  expect((await xp.credit(a, user, rev, { source: "voice", time }))?.total).toBe(47);
  expect(await xp.credit(a, user, rev, { source: "voice", time: time + 59000 })).toBeUndefined();
  expect((await xp.credit(a, user, rev, { ...chat, time: time + 60000 }))?.total).toBe(92);
  expect(await xp.due([a])).toEqual([]);
  const row = (await xp.credit(a, user, rev, { ...chat, time: time + 120000 }))!;
  expect(row.total).toBe(100);
  expect(row.levelUp).toBe(true);
  expect(row.syncAt).toBeInstanceOf(Date);
  expect(await xp.credit(a, user, rev, { ...chat, time: time + 180000 })).toBeUndefined();
  expect(await xpStore(db).due([a])).toEqual([{ guildId: a, userId: user }]);
  expect(await xp.due([])).toEqual([]);
  await xp.finish(row, false);
  expect(await xp.due([a])).toEqual([]);
  expect((await xp.credit(a, user, rev, { ...chat, time: time + 86400000 }))?.total).toBe(145);
  expect(await xp.credit(a, user, rev, { source: "voice", time: time + 120000 })).toBeUndefined();
  const day = Math.floor(time / 86400000);
  expect(await xp.history(a, user, day + 1)).toEqual([
    { guildId: a, userId: user, day, chat: 98, voice: 2, adjustment: 0, total: 100 },
    { guildId: a, userId: user, day: day + 1, chat: 45, voice: 0, adjustment: 0, total: 145 },
  ]);
  expect(await xp.history(b, user, day + 1)).toEqual([]);
  expect(await xp.history(a, user, day + 91)).toEqual([]);
  const adjust = { source: "set" as const, expected: 145, total: 250 };
  expect(await xp.credit(a, user, rev, { ...adjust, expected: 144 })).toBeUndefined();
  expect(await xp.credit(a, user, rev, { ...adjust, total: -1 })).toBeUndefined();
  const changed = (await xp.credit(a, user, rev, adjust))!;
  expect(changed.total).toBe(250);
  expect(changed.levelUp).toBe(false);
  expect((await xp.history(a, user)).at(-1)?.adjustment).toBe(105);
  expect(await xp.leaderboard(b, 0)).toEqual([]);
  expect(await xp.leaderboard(a, 0)).toEqual([{ userId: user, total: 250, place: 1, size: 1 }]);
  expect(await xp.leaderboard(a, 1)).toEqual([]);
  expect(await xp.rank(a, 200)).toBe(2);
  expect(await xp.rank(b, 200)).toBe(1);
  expect(await xp.rank(a, 250)).toBe(1);
  await xp.finish(changed, true);
  expect(await xp.due([a])).toEqual([]);
  await xp.queue(a, user);
  expect(await xp.due([a])).toHaveLength(1);
  const role = { guildId: a, roleId: b, level: 2, color: 1, name: "Lv 2" };
  await xp.remember(role);
  await xp.remember({ ...role, color: 2 });
  expect(await xpStore(db).list(a)).toEqual([{ ...role, color: 2 }]);
  expect(await xp.list(b)).toEqual([]);
  await xp.grants(changed, [b]);
  const current = (await xpStore(db).get(a, user))!;
  expect(current.grants).toEqual([b]);
  await xp.finish(current, false);
  await xp.forget(b, b);
  expect(await xp.due([a])).toEqual([]);
  await xp.forget(a, b);
  expect(await xp.list(a)).toEqual([]);
  expect(await xp.due([a])).toHaveLength(1);
  for (let i = 0; i < 11; i++)
    await xp.credit(a, "player" + i, rev, {
      source: "set",
      expected: 0,
      total: i === 0 ? 250 : 150 - i,
    });
  expect((await xp.leaderboard(a, 0)).map((p) => p.place)).toEqual([1, 1, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect((await xp.leaderboard(a, 1)).map((p) => p.place)).toEqual([11, 12]);
  expect(await xp.rank(a, 149)).toBe(3);
  expect(await xp.configure(a, snapshot, { ...levels, enabled: false })).toBe(true);
  expect(await xp.due([a])).toEqual([]);
  expect(await xp.credit(a, user, rev + 1, chat)).toBeUndefined();
  expect((await xp.get(a, user))?.total).toBe(250);
}

async function verifyCards(db: PgDatabase<PgQueryResultHKT>) {
  const { media } = fakeMedia(db);
  const store = rankStore(db, media);
  const original = {
    theme: "moon" as const,
    accent: "#98CAFA",
    background: await fixtureImage("orange"),
  };
  expect(await store.read(a, user)).toBeUndefined();
  expect(await store.save(a, user, 0, original)).toBe(true);
  expect(await store.save(a, user, 0, defaultStyle)).toBe(false);
  expect(await rankStore(db, media).read(a, user)).toEqual({
    guildId: a,
    userId: user,
    revision: 1,
    ...original,
  });
  expect(await store.read(b, user)).toBeUndefined();
  expect(await store.read(a, b)).toBeUndefined();
  expect(await store.save(a, user, 1, defaultStyle)).toBe(true);
  expect(await store.save(a, user, 1, original)).toBe(false);
  expect(await store.read(a, user)).toEqual({
    guildId: a,
    userId: user,
    revision: 2,
    ...defaultStyle,
  });
  await expect(
    db.transaction(async (tx) =>
      rankStore(tx, media).save(a, user, 2, { ...original, accent: "bad" }),
    ),
  ).rejects.toThrow();
  await expect(
    db.transaction(async (tx) =>
      rankStore(tx, media).save(a, user, 2, { ...original, background: Buffer.alloc(0) }),
    ),
  ).rejects.toThrow();
}
