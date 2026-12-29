import { migrationsFolder } from "@fernn/database/migrations";
import { moderationStore } from "../../src/database/moderation.ts";
import { trackActivity } from "../../src/database/activity.ts";
import { DiscordAPIError, Events } from "discord.js";
import { expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { Collection, type Client } from "discord.js";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { action, reply } from "@fernn/contract";
import { webImage } from "../../src/media/images.ts";
import { dashboard } from "../../src/database/dashboard.ts";
import { automationStore } from "../../src/database/automation.ts";
import { rankStore } from "../../src/database/rank.ts";
import { repository } from "@fernn/database/repository";
import { guildActivity } from "@fernn/database/schema";
import { utcDay, xpStore } from "../../src/database/xp.ts";
import {
  fixture,
  actorId,
  guildId,
  channelId,
  roleId,
  admin,
  none,
  other,
} from "./automation-fixture.ts";

it("rejects input outside the shared contract", () => {
  for (const input of [
    { kind: "read", actor: other },
    { kind: "read", page: { source: "ranking", index: -1 } },
    { kind: "read", page: { source: "cases", index: 10000 } },
    { kind: "roles", revision: 1, humans: [roleId, roleId], bots: [], selectable: [] },
    { kind: "voice", revision: 0, channel: "bad" },
    { kind: "language", locale: "fr" },
    { kind: "card", revision: 0, theme: "gold", accent: "#xyz" },
  ]) {
    expect(action.safeParse(input).success).toBe(false);
  }
});
it("limits images before decoding and emits webp", async () => {
  await expect(webImage(Buffer.from("bm90LWEtcGljdHVyZQ==", "base64"), true)).rejects.toThrow();
  await expect(webImage(Buffer.alloc(5242881), true)).rejects.toThrow();
  await expect(webImage(Buffer.from("iVBORw0KGgo=", "base64"), true)).rejects.toThrow();
  const png = await sharp({ create: { width: 96, height: 96, channels: 3, background: "#8844ee" } })
    .png({ compressionLevel: 0 })
    .toBuffer();
  const result = await webImage(png, true);
  const staticImage = await webImage(png, false);
  expect(staticImage).toEqual(png);
  const large = await sharp({
    create: { width: 1600, height: 900, channels: 3, background: "#8844ee" },
  })
    .png()
    .toBuffer();
  const normalized = await webImage(large, false);
  expect(await sharp(normalized).metadata()).toMatchObject({
    width: 1200,
    height: 675,
    format: "webp",
  });
  expect(await sharp(result).metadata()).toMatchObject({
    format: "webp",
    width: 1200,
    height: 480,
  });
});
it("revalidates membership on every request, restricts settings and detects concurrent bot edits", async () => {
  const pg = new PGlite();
  try {
    const db = drizzle(pg);
    await migrate(db, { migrationsFolder });
    await migrate(db, { migrationsFolder });
    const store = repository(db);
    await store.synchronize([guildId, other]);
    const services = {
      store,
      moderation: moderationStore(db),
      xp: xpStore(db),
      cards: rankStore(db),
      automation: automationStore(db),
      messageContent: true,
    };
    const { guild, member, emitter, log, channel } = fixture();
    const today = utcDay();
    await db
      .insert(guildActivity)
      .values([179, 180].map((age) => ({ guildId, day: today - age, messages: age })));
    const stop = trackActivity(emitter as Client, db, log);
    emitter.emit(Events.MessageCreate, { guildId, author: { bot: false } });
    emitter.emit(Events.MessageCreate, { guildId, author: { bot: true } });
    emitter.emit(Events.GuildMemberAdd, member);
    emitter.emit(Events.GuildMemberRemove, member);
    emitter.emit(Events.VoiceStateUpdate, { channelId: null }, { guild, channelId, member });
    await stop();
    expect(await db.select().from(guildActivity)).toHaveLength(2);
    Object.assign(guild, { available: true });
    guild.roles.cache = new Collection(guild.roles.cache);
    Object.assign(member, { displayName: "Luna" });
    const client = { guilds: { cache: new Map([[guildId, guild]]) } } as unknown as Client;
    const call = (input: unknown, id = guildId) =>
      dashboard(client, db, services, actorId, id, input);
    const read = { kind: "read" };
    expect(await call(read)).toMatchObject({
      ok: true,
      data: {
        admin: {
          activity: [
            { messages: 179, day: today - 179 },
            { messages: 1, voiceEntries: 1, joins: 1, leaves: 1 },
          ],
        },
      },
    });
    const welcome = { kind: "welcome", revision: 0, channel: channelId, text: "Hi {user}" };
    expect(await call(read, other)).toEqual({ ok: false, error: "denied" });
    expect(await call({ ...read, guild: other })).toMatchObject({ error: "invalid" });
    expect(await call(read)).toMatchObject({
      ok: true,
      data: { admin: { settings: { roles: { revision: 0 } } } },
    });
    expect(await call({ ...welcome, text: "{unsafe}" })).toMatchObject({ error: "invalid" });
    expect(await call({ ...welcome, channel: other })).toMatchObject({ error: "invalid" });
    expect(await call(welcome)).toMatchObject({
      ok: true,
      data: { admin: { settings: { welcome: { revision: 1, text: welcome.text } } } },
    });
    expect(await call(welcome)).toMatchObject({ error: "conflict" });
    expect(
      await call({ kind: "roles", revision: 1, humans: [roleId], bots: [], selectable: [] }),
    ).toMatchObject({ ok: true });
    const simulation = {
      kind: "protection",
      mode: "simulate",
      filters: ["words"],
      words: "test",
      domains: "",
    };
    expect(await call({ ...simulation, revision: 2 })).toMatchObject({ error: "invalid" });
    expect(await call({ kind: "logs", revision: 2, channel: channelId })).toMatchObject({
      ok: true,
    });
    expect(
      await call({ kind: "events", revision: 3, channel: channelId, groups: ["messages"] }),
    ).toMatchObject({ ok: true });
    expect(await call({ ...simulation, revision: 4, words: "" })).toMatchObject({
      error: "invalid",
    });
    expect(
      await call({
        kind: "protection",
        revision: 4,
        mode: "simulate",
        words: "test",
        domains: "",
        filters: ["words"],
      }),
    ).toMatchObject({ ok: true });
    expect(
      await call({
        kind: "raid",
        revision: 5,
        mode: "simulate",
        joins: 8,
        ageHours: 0,
        seconds: 10,
        minutes: 5,
        channels: [],
      }),
    ).toMatchObject({ ok: true });
    expect(await call({ kind: "voice", revision: 6, channel: channelId })).toMatchObject({
      error: "invalid",
    });
    expect(
      await call({
        kind: "levels",
        revision: 6,
        enabled: true,
        colors: true,
        format: "Lv {level}",
        max: 100,
        message: 10,
        voice: 2,
        cooldown: 60,
        daily: 500,
        announce: null,
      }),
    ).toMatchObject({ ok: true });
    guild.roles.cache.get(other)!.managed = true;
    const farewell = {
      kind: "farewell",
      revision: 7,
      channel: channelId,
      text: "Até logo, {user}",
      reasons: ["leave", "kick", "ban"],
    };
    expect(await call({ ...farewell, reasons: [] })).toMatchObject({ error: "invalid" });
    expect(await call({ kind: "logs", revision: 7, channel: null })).toMatchObject({
      error: "invalid",
    });
    expect(
      await call({ kind: "events", revision: 7, channel: channelId, groups: [] }),
    ).toMatchObject({ error: "invalid" });
    expect(
      await call({ kind: "events", revision: 7, channel: other, groups: ["voice"] }),
    ).toMatchObject({ error: "invalid" });
    expect(
      await call({ kind: "roles", revision: 7, humans: [], selectable: [other], bots: [] }),
    ).toMatchObject({ error: "invalid" });
    expect(await call(farewell)).toMatchObject({
      ok: true,
      data: { admin: { settings: { farewell: { reasons: farewell.reasons } } } },
    });
    expect(await call({ ...farewell, revision: 8, channel: null })).toMatchObject({ ok: true });
    expect(await call({ kind: "events", revision: 9, channel: null, groups: [] })).toMatchObject({
      ok: true,
    });
    expect(await call({ kind: "voice", revision: 10, channel: null })).toMatchObject({ ok: true });
    const react = vi.fn().mockResolvedValue(undefined);
    const sent = { id: "756789012345678901", react, reactions: { resolve: vi.fn() } };
    channel.send.mockResolvedValue(sent);
    channel.messages.fetch.mockResolvedValue({ ...sent, id: other });
    const reaction = {
      kind: "reaction",
      revision: 11,
      role: roleId,
      emoji: "💜",
      title: "Lunar",
      channel: channelId,
      message: null,
    };
    expect(await call({ ...reaction, emoji: "bad" })).toMatchObject({ error: "invalid" });
    expect(await call(reaction)).toMatchObject({ ok: true });
    expect(channel.send).toHaveBeenCalledTimes(1);
    expect(await call({ ...reaction, revision: 12, title: "", message: other })).toMatchObject({
      ok: true,
    });
    expect(channel.messages.fetch).toHaveBeenCalledWith({ message: other, force: true });
    expect(react).toHaveBeenCalledTimes(2);
    expect(channel.send).toHaveBeenCalledTimes(1);
    const warning = {
      kind: "moderate",
      target: actorId,
      operation: "warn",
      minutes: 5,
      confirmed: true,
      reason: "Test",
    };
    expect(await call(warning)).toMatchObject({ error: "denied" });
    expect(await call({ ...warning, confirmed: false })).toMatchObject({ error: "invalid" });
    const operationId = randomUUID();
    const tracked = { ...warning, target: other, operation: "timeout", operationId };
    const timeout = vi.fn().mockResolvedValue(undefined);
    const target = {
      ...member,
      id: other,
      permissions: none,
      user: { id: other, bot: false },
      moderatable: true,
      timeout,
    };
    guild.members.fetch.mockImplementation(({ user }: { user: string }) =>
      Promise.resolve(user === other ? target : member),
    );
    Object.assign(guild.members, { fetchMe: vi.fn().mockResolvedValue({ ...member, id: "bot" }) });
    const simultaneous = await Promise.all([call(tracked), call(tracked)]);
    expect(timeout).toHaveBeenCalledTimes(1);
    for (const item of simultaneous)
      expect(item).toMatchObject({ ok: true, data: { admin: { operation: { operationId } } } });
    vi.useFakeTimers({ toFake: ["Date"] });
    const completed = await call({ ...read, operationId });
    expect(completed).toMatchObject({
      ok: true,
      data: { admin: { operation: { operationId, status: "done", notificationFailed: true } } },
    });
    expect(reply.safeParse(completed).success).toBe(true);
    expect(await call(tracked)).toEqual(completed);
    vi.useRealTimers();
    expect(await call({ ...tracked, reason: "Different" })).toEqual({
      ok: false,
      error: "conflict",
    });
    expect(await call({ ...tracked, minutes: 7 })).toEqual({ ok: false, error: "conflict" });
    expect(timeout).toHaveBeenCalledTimes(1);
    const uncertain = { ...tracked, operationId: randomUUID(), operation: "untimeout" };
    timeout.mockRejectedValueOnce(new Error("Lost response"));
    expect(await call(uncertain)).toMatchObject({
      ok: true,
      data: { admin: { operation: { status: "unknown" } } },
    });
    expect(await call(uncertain)).toMatchObject({
      ok: true,
      data: { admin: { operation: { status: "unknown" } } },
    });
    expect(timeout).toHaveBeenCalledTimes(2);
    const rejected = { ...tracked, operationId: randomUUID() };
    timeout.mockRejectedValueOnce(
      new DiscordAPIError(
        { message: "Missing permissions", code: 50013 },
        50013,
        403,
        "PATCH",
        "https://discord.com/api/v10/isolated",
        {},
      ),
    );
    for (let attempt = 0; attempt < 2; attempt++)
      expect(await call(rejected)).toMatchObject({
        ok: true,
        data: { admin: { operation: { status: "failed", operationId: rejected.operationId } } },
      });
    expect(timeout).toHaveBeenCalledTimes(3);
    expect(await call({ ...warning, target: other })).toMatchObject({ ok: true });
    const missing = await call({ ...read, operationId: randomUUID() });
    expect(missing.ok && missing.data.admin?.operation).toBeUndefined();
    expect(await call({ ...warning, operationId: randomUUID(), target: other })).toMatchObject({
      ok: true,
      data: { admin: { operation: { status: "done" } } },
    });
    const secondPage = await call({ ...read, page: { source: "cases", index: 1 } });
    expect(secondPage).toMatchObject({
      ok: true,
      data: { admin: { cases: [], moreCases: false } },
    });
    member.permissions = none;
    expect(await call({ kind: "notice", id: randomUUID(), all: true })).toMatchObject({
      error: "denied",
    });
    for (const source of ["cases", "audit", "notices"])
      expect(await call({ ...read, page: { source, index: 1 } })).toMatchObject({
        error: "denied",
      });
    expect(await call({ ...read, page: { source: "ranking", index: 1 } })).toMatchObject({
      ok: true,
      data: { ranking: [] },
    });
    expect(await call({ ...read, operationId })).toMatchObject({ error: "denied" });
    expect(await call({ ...warning, target: other })).toMatchObject({ error: "denied" });
    expect(await call({ ...welcome, revision: 7 })).toEqual({ ok: false, error: "denied" });
    const regular = await call(read);
    expect(regular.ok && regular.data.admin).toBeUndefined();
    const card = { kind: "card", revision: 0, theme: "azure", accent: null };
    expect(await call(card)).toMatchObject({
      ok: true,
      data: { personal: { card: { theme: "azure" } } },
    });
    expect(await call(card)).toMatchObject({ error: "conflict" });
    expect(await call({ kind: "language", locale: null })).toMatchObject({ ok: true });
    member.permissions = admin;
    member.pending = true;
    expect(await call(read)).toMatchObject({ error: "denied" });
    member.pending = false;
    guild.members.fetch.mockRejectedValueOnce(new Error("departed"));
    expect(await call(read)).toMatchObject({ error: "denied" });
    expect(guild.members.fetch).toHaveBeenLastCalledWith({ user: actorId, force: true });
    expect(await services.automation.read(other, true)).toMatchObject({
      revision: 0,
      automation: {},
    });
  } finally {
    vi.useRealTimers();
    await pg.close();
  }
}, 30000);
