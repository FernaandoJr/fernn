import { expect, it } from "vitest";
import { period, dayMs, dateKey, inPeriod, previous, delta } from "@/features/dashboard/period";
import { asCsv } from "@/features/dashboard/csv";
import { exportKey } from "@/features/dashboard/queries";
it("partitions exports by account, server, dates, source and UTC", () => {
  const scope = { actorId: "person", guildId: "server" };
  const dates = period("7d", 100);
  const key = exportKey(scope, true, dates);
  expect(key).toEqual(["export", "person", "server", "activity", 94, 101, "UTC"]);
  expect(exportKey(scope, false, dates)).not.toEqual(key);
  expect(exportKey(scope, true, previous(dates))).not.toEqual(key);
  expect(exportKey({ ...scope, actorId: "other" }, true, dates)).not.toEqual(key);
  expect(exportKey({ ...scope, guildId: "other" }, true, dates)).not.toEqual(key);
});
const today = Date.parse("2024-03-01") / dayMs;
it("compares equal UTC intervals across leap days", () => {
  const p = period("previous", today);
  expect(dateKey(p.start)).toBe("2024-02-01");
  expect(p.end - p.start).toBe(29);
  expect(previous(p).end).toBe(p.start);
  expect(previous(p).end - previous(p).start).toBe(29);
  expect(period("month", today).start).toBe(today);
  expect(period("today", today).end).toBe(today + 1);
  expect(period("90d", today).start).toBe(today - 89);
  expect(period("yesterday", today).start).toBe(today - 1);
});
it("accepts only real inclusive custom dates within retention and preserves gaps", () => {
  for (const q of [
    "2024-02-30..2024-03-01",
    "2024-02-28..2024-02-01",
    "2024-01-01..2025-01-01",
    "2023-01-01..2024-01-01",
    "abc",
  ])
    expect(period(q, today).key).toBe("30d");
  const p = period("2024-02-28..2024-03-01", today);
  expect(p.key).toBe("custom");
  expect(
    inPeriod([{ day: today - 3 }, { day: today - 2 }, { day: today }, { day: today + 1 }], p),
  ).toEqual([{ day: today - 2 }, { day: today }]);
  expect(delta(3, 0, "en-US")).toBe("+3");
  expect(delta(1, 2, "en-US")).toBe("-50%");
});
it("quotes multiline values and neutralizes spreadsheet formulas without losing numbers", () => {
  expect(asCsv([[" =1", "@name", "+1", "-2", 'á,"b"\nc', -2]])).toBe(
    '\uFEFF"\' =1","\'@name","\'+1","\'-2","á,""b""\nc","-2"',
  );
});
