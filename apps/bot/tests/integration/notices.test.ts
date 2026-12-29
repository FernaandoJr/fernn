import { it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { migrationsFolder } from "@fernn/database/migrations";
import { repository } from "@fernn/database/repository";
import { dashboardNotices, dashboardReads } from "@fernn/database/schema";
import type { Diagnostics } from "@fernn/contract";
import {
  inbox,
  recordNotice,
  markNotices,
  purgeNotices,
  reconcile,
} from "../../src/database/notices.ts";
it("separates acknowledgements, reopens recurrences and expires notice history with its receipts", async () => {
  const pg = new PGlite();
  try {
    const db = drizzle(pg);
    await migrate(db, { migrationsFolder });
    const a = "123456789012345678",
      b = "223456789012345678";
    await repository(db).synchronize([a, b]);
    const issue: Diagnostics = {
      checkedAt: new Date().toISOString(),
      language: null,
      status: "attention",
      issues: [{ code: "roleAccess", section: "roles" }],
    };
    await Promise.all([reconcile(db, a, 0, issue), reconcile(db, a, 0, issue)]);
    const start = await inbox(db, a, "alice");
    expect(start.items).toHaveLength(1);
    const id = start.items[0]!.id;
    const mark = { id, kind: "notice" as const, all: false };
    expect(await markNotices(db, b, "alice", mark)).toBe(false);
    expect((await inbox(db, b, "alice")).items).toHaveLength(0);
    expect((await inbox(db, a, "alice")).unread).toBe(1);
    await markNotices(db, a, "alice", mark);
    await markNotices(db, a, "alice", mark);
    expect((await inbox(db, a, "alice")).unread).toBe(0);
    expect((await inbox(db, a, "bob")).unread).toBe(1);
    await reconcile(db, a, 0, { ...issue, status: "unknown", issues: [] });
    await reconcile(db, a, 1, { ...issue, status: "healthy", issues: [] });
    expect((await inbox(db, a, "alice")).items[0]).toMatchObject({
      id,
      read: true,
      resolved: false,
    });
    await reconcile(db, a, 0, { ...issue, status: "healthy", issues: [] });
    expect((await inbox(db, a, "bob")).items[0]).toMatchObject({ id, read: false, resolved: true });
    await reconcile(db, a, 0, { ...issue, checkedAt: new Date().toISOString() });
    expect((await inbox(db, a, "alice")).unread).toBe(1);
    for (let i = 0; i < 10; i++) await recordNotice(db, a, "raidAlert", String(i));
    await recordNotice(db, a, "raidAlert", "1");
    await recordNotice(db, a, "deliveryFailure", "1");
    const first = await inbox(db, a, "bob");
    expect(first).toMatchObject({ more: true, unread: 13 });
    expect((await inbox(db, a, "bob", 1)).items).toHaveLength(3);
    await markNotices(db, a, "bob", { ...mark, id: first.items[0]!.id, all: true });
    expect((await inbox(db, a, "bob")).unread).toBe(0);
    expect((await inbox(db, a, "alice")).unread).toBe(12);
    await db.update(dashboardNotices).set({ lastSeen: new Date(0) });
    await purgeNotices(db);
    expect(await db.select().from(dashboardReads)).toHaveLength(0);
    expect(await db.select().from(dashboardNotices)).toHaveLength(0);
  } finally {
    await pg.close();
  }
});
