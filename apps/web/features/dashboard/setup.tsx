"use client";
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { useTranslations, useLocale } from "next-intl";
import {
  TriangleAlert,
  ChevronRight,
  ChevronDown,
  Circle,
  CheckCircle2,
  ArrowUpRight,
  EyeOff,
  Activity,
} from "lucide-react";
import type { Diagnostics, Snapshot } from "@fernn/contract";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
export function ActionRequired({
  info,
  select,
}: {
  info: Diagnostics;
  select: (s: Section) => void;
}) {
  const state = useHealth(info),
    t = useTranslations();
  const issue = info.issues[0];
  if (!issue || (state !== "attention" && state !== "healthy")) return null;
  return (
    <Button
      variant="ghost"
      onClick={() => select(issue.code === "logAccess" ? "logs" : issue.section)}
      className="h-auto min-h-12 w-full justify-start gap-3 rounded-lg bg-muted px-3 py-2 text-left whitespace-normal hover:bg-(--selected)"
    >
      <TriangleAlert className="text-(--attention)" aria-hidden />
      <span className="min-w-0 text-sm wrap-anywhere">
        <span className="font-semibold">{t(issue.section)}</span> · {t(issue.code)}
      </span>
      <ChevronRight className="ml-auto" aria-hidden />
    </Button>
  );
}
export function Setup({
  promoted = false,
  admin,
  guild,
  select,
  refresh,
}: {
  promoted?: boolean;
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
  const details = (
    <>
      {(state !== "healthy" || info?.ping !== undefined) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {state !== "healthy" && <Activity className="size-4" />}
          {state !== "healthy" && t(states[state])}
          {known && info?.ping !== undefined && (
            <span className="text-xs text-muted-foreground">Discord Gateway · {info.ping} ms</span>
          )}
        </div>
      )}
      {info && (
        <p className="text-xs text-muted-foreground">
          {t("checkWhen")} ·{" "}
          <time dateTime={info.checkedAt}>{new Date(info.checkedAt).toLocaleString(locale)}</time>
        </p>
      )}
      {known &&
        info?.issues.slice(promoted ? 1 : 0).map(({ section, code }) => (
          <Button
            key={section + code}
            variant="outline"
            className="h-auto justify-between py-2 text-left whitespace-normal"
            onClick={() => select(code === "logAccess" ? "logs" : section)}
          >
            <span>
              {t(section)} · {t(code)}
            </span>
            <ArrowUpRight />
          </Button>
        ))}
      <Button
        size="sm"
        className="mt-auto self-start max-md:min-h-12"
        variant="outline"
        disabled={!refresh}
        onClick={refresh}
      >
        {t("checkAgain")}
      </Button>
    </>
  );
  const hidden = preference ?? count === steps.length;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {!hidden && (
        <Card className="min-w-0 gap-3 p-4 shadow-none">
          <div className="flex items-center gap-2">
            <h2 id="setup-guide" className="text-base font-semibold">
              {t("setupGuide")}
            </h2>
            <Button
              variant="ghost"
              className="ml-auto max-md:size-12"
              size="icon-sm"
              aria-label={t("hideGuide")}
              onClick={() => store.getState().showGuide(guild, false)}
            >
              <EyeOff />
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
              const Icon = ok ? CheckCircle2 : Circle;
              return (
                <Button
                  key={key}
                  variant="ghost"
                  size="sm"
                  className="h-auto max-md:min-h-12 justify-start px-0 py-2 text-left whitespace-normal"
                  onClick={() => (target === "overview" ? refresh?.() : select(target))}
                >
                  <Icon className={ok ? "text-(--success)" : "text-muted-foreground"} />
                  <span className="min-w-0 wrap-anywhere">{t(key)}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {ok ? "" : i === 1 ? t("checkAuto") : i > 1 ? t("setupOptional") : ""}
                  </span>
                  <ArrowUpRight />
                </Button>
              );
            })}
          </div>
        </Card>
      )}
      <Card
        className={"min-w-0 self-start gap-3 p-4 shadow-none" + (hidden ? " lg:col-span-2" : "")}
      >
        {state === "healthy" ? (
          <Collapsible>
            <h2>
              <CollapsibleTrigger asChild>
                <Button
                  variant="ghost"
                  className="h-auto w-full flex-wrap justify-start px-0 text-left whitespace-normal max-md:min-h-12 [&[data-state=open]>svg:last-child]:rotate-180"
                >
                  <span className="text-base font-semibold">{t("checkHealth")}</span>
                  <span className="inline-flex items-center gap-1 text-(--success)">
                    <CheckCircle2 />
                    {t("checkGood")}
                  </span>
                  <ChevronDown className="ml-auto" />
                </Button>
              </CollapsibleTrigger>
            </h2>
            <CollapsibleContent className="flex flex-col gap-3 pt-3">{details}</CollapsibleContent>
          </Collapsible>
        ) : (
          <>
            <h2 className="text-base font-semibold">{t("checkHealth")}</h2>
            {details}
          </>
        )}
      </Card>
    </div>
  );
}
