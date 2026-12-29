import { it, expect } from "vitest";
import { messages, translate, language } from "@/lib/locales";
import { ApiError, readMessage, writeMessage } from "@/lib/http/errors";
import { groups } from "@/features/dashboard/sections";
import auditLabels from "@/lib/audit-labels.json";
it.each(["pt-BR", "en-US", "es-ES"] as const)(
  "renders settings, dates, counts and failures for %s",
  (locale) => {
    const t = translate(locale);
    expect(Object.keys(messages[locale]).sort()).toEqual(Object.keys(messages["pt-BR"]).sort());
    expect(Object.keys(auditLabels[locale]).sort()).toEqual(
      Object.keys(auditLabels["pt-BR"]).sort(),
    );
    for (const key of groups.flatMap((group) => group.items)) expect(t.has(key)).toBe(true);
    expect(t("draftFields", { count: 1 })).toMatch(/^1 /);
    expect(t("draftFields", { count: 2 })).toMatch(/^2 /);
    expect(t("draftFields", { count: 0 })).not.toContain("count");
    expect(t("draftFields", { count: 12345 })).toContain((12345).toLocaleString(locale));
    const time = new Date("2026-12-29T10:23:00Z").toLocaleTimeString(locale, { timeZone: "UTC" });
    expect(t("lastSync", { time })).toContain(time);
    for (const code of [
      "denied",
      "unauthorized",
      "network",
      "timeout",
      "notFound",
      "malformed",
      "invalid",
      "conflict",
      "limited",
    ] as const)
      expect(t.has(readMessage(new ApiError(code)))).toBe(true);
    expect(writeMessage("limited", "card")).toBe("");
    expect(writeMessage("denied", "reaction")).toBe("");
    expect(writeMessage("conflict", "voice")).toBe("conflict");
  },
);
it.each([
  ["pt-BR", "1 registro carregado", "1 selecionado", "1 não lida", "0 de 1 dia com registros"],
  ["en-US", "1 record loaded", "1 selected", "1 unread", "0 of 1 day with records"],
  ["es-ES", "1 registro cargado", "1 seleccionado", "1 sin leer", "0 de 1 día con registros"],
] as const)(
  "announces singular dashboard counts in %s",
  (locale, loaded, selected, unread, days) => {
    const t = translate(locale);
    expect(t("loadedRows", { count: 1 })).toBe(loaded);
    expect(t("selectedRows", { count: 1 })).toBe(selected);
    expect(t("noticeUnread", { count: 1 })).toBe(unread);
    expect(t("missingDays", { days: 0, total: 1 })).toBe(days);
  },
);
it.each([0, 2])("uses plural Brazilian Portuguese counts for %i", (count) => {
  const t = translate("pt-BR");
  expect(t("noticeUnread", { count })).toBe(count + " não lidas");
  expect(t("loadedRows", { count })).toBe(count + " registros carregados");
  expect(t("selectedRows", { count })).toBe(count + " selecionados");
});
it("rejects invalid locale paths instead of mixing message sets", () =>
  expect(() => language("invalid")).toThrow());
