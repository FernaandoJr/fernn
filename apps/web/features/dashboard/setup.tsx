"use client";
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { useTranslations, useLocale } from "next-intl";
import { ArrowRightUpLineDuotone } from "@icons-d2/react/icons/arrow-right-up-line-duotone";
import { CheckCircleLineDuotone } from "@icons-d2/react/icons/check-circle-line-duotone";
import { EyeClosedLineDuotone } from "@icons-d2/react/icons/eye-closed-line-duotone";
import { PulseLineDuotone } from "@icons-d2/react/icons/pulse-line-duotone";
import { RecordLineDuotone } from "@icons-d2/react/icons/record-line-duotone";
import type { Diagnostics, Snapshot } from "@fernn/contract";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useDashboardStore } from "@/stores/dashboard";
import type { Section } from "./sections";
type Admin = NonNullable<Snapshot["admin"]>;
const states = {
  healthy: "checkGood",
  attention: "checkWarn",
  offline: "checkOffline",
  unknown: "checkUnknown",
} as const;
function setupSteps({ settings: s, diagnostics: d }: Admin, known: boolean) {
  const valid = (key: Section) => known && !d?.issues.some((issue) => issue.section === key);
  return [
    ["checkInstall", "overview", true],
    ["checkLanguage", "language", !!d?.language],
    ["welcome", "welcome", !!s.welcome.channel && valid("welcome")],
    ["roles", "roles", !!(s.roles.humans.length + s.roles.bots.length) && valid("roles")],
    ["raid", "raid", s.raid.mode === "active" && valid("raid")],
  ] as const;
}
function useHealth(info?: Diagnostics) {
  const limit = info ? Date.parse(info.checkedAt) + 120000 : 0;
  const [expired, setExpired] = useState(0);
  useEffect(() => {
    if (!limit) return;
    const timer = setTimeout(() => setExpired(limit), Math.max(0, limit - Date.now()));
    return () => clearTimeout(timer);
  }, [limit]);
  if (!info || expired === limit || limit < Date.now() || limit > Date.now() + 150000)
    return "unknown";
  return info.status;
}
export function Setup({
  admin,
  guild,
  select,
  refresh,
}: {
  admin: Admin;
  guild: string;
  select: (key: Section) => void;
  refresh?: () => void;
}) {
  const store = useDashboardStore();
  const preference = useStore(store, (s) => s.hidden[guild]);
  const t = useTranslations(),
    locale = useLocale(),
    info = admin.diagnostics;
  const state = useHealth(info),
    known = state === "healthy" || state === "attention";
  const steps = setupSteps(admin, known);
  const count = steps.filter((row) => row[2]).length,
    percent = Math.round((count / steps.length) * 100);
  const hidden = preference ?? count === steps.length;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {!hidden && (
        <Card className="min-w-0 gap-3 p-4 shadow-none">
          <div className="flex items-center gap-2">
            <h2 id="setup-guide" className="text-sm font-semibold">
              {t("setupGuide")}
            </h2>
            <Button
              variant="ghost"
              className="ml-auto"
              size="icon-sm"
              aria-label={t("hideGuide")}
              onClick={() => store.getState().showGuide(guild, false)}
            >
              <EyeClosedLineDuotone />
            </Button>
          </div>
          <div className="flex items-center gap-3 text-xs tabular-nums">
            <Progress aria-label={t("setupGuide")} value={percent} />
            <span className="whitespace-nowrap">
              {count}/{steps.length} · {percent}%
            </span>
          </div>
          <div className="flex flex-col">
            {steps.map(([key, target, ok], i) => {
              const Icon = ok ? CheckCircleLineDuotone : RecordLineDuotone;
              return (
                <Button
                  key={key}
                  variant="ghost"
                  size="sm"
                  className="h-auto flex-wrap justify-start px-0 py-2 text-left whitespace-normal"
                  onClick={() => (target === "overview" ? refresh?.() : select(target))}
                >
                  <Icon
                    className={
                      ok ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"
                    }
                  />
                  <span>{t(key)}</span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {ok ? "✓" : i === 1 ? t("checkAuto") : i > 1 ? t("setupOptional") : ""}
                  </span>
                  <ArrowRightUpLineDuotone />
                </Button>
              );
            })}
          </div>
        </Card>
      )}
      <Card className={"min-w-0 gap-3 p-4 shadow-none" + (hidden ? " lg:col-span-2" : "")}>
        <h2 className="text-sm font-semibold">{t("checkHealth")}</h2>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <PulseLineDuotone className="size-4" />
          {t(states[state])}
          {known && info?.ping !== undefined && (
            <span className="text-xs text-muted-foreground">Discord Gateway · {info.ping} ms</span>
          )}
        </div>
        {info && (
          <p className="text-xs text-muted-foreground">
            {t("checkWhen")} ·{" "}
            <time dateTime={info.checkedAt}>{new Date(info.checkedAt).toLocaleString(locale)}</time>
          </p>
        )}
        {known &&
          info?.issues.map(({ section, code }) => (
            <Button
              key={section + code}
              variant="outline"
              className="h-auto justify-between py-2 text-left whitespace-normal"
              onClick={() => select(code === "logAccess" ? "logs" : section)}
            >
              <span>
                {t(section)} · {t(code)}
              </span>
              <ArrowRightUpLineDuotone />
            </Button>
          ))}
        <Button
          size="sm"
          className="mt-auto self-start"
          variant="outline"
          disabled={!refresh}
          onClick={refresh}
        >
          {t("checkAgain")}
        </Button>
      </Card>
    </div>
  );
}
