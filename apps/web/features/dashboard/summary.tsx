"use client";
import { useLocale, useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { Scope } from "./api";
import type { Section } from "./sections";
import { useSlice } from "./selectors";
import { usePeriod } from "./use-period";
import { dayMs } from "./period";
import auditLabels from "@/lib/audit-labels.json";
import { ExperienceChart, Traffic } from "./overview";

import { Setup } from "./setup";
export function Summary({
  scope,
  select,
  refresh,
}: {
  scope: Scope;
  select: (s: Section) => void;
  refresh?: () => void;
}) {
  const t = useTranslations(),
    locale = useLocale(),
    p = usePeriod();
  const data = useSlice(scope, (s) => s);
  if (!data) return null;
  const { player, admin, ranking } = data;
  const labels: Record<string, string> = auditLabels[locale as keyof typeof auditLabels];
  const recent = admin?.audit
    .filter((row) => {
      const ts = Date.parse(row.createdAt);
      return ts >= p.start * dayMs && ts < p.end * dayMs;
    })
    .slice(0, 4);
  return (
    <>
      <div className="grid min-w-0 gap-4 lg:grid-cols-3 [&_[data-slot=card]]:h-full">
        <div className="min-w-0 lg:col-span-2">
          {admin ? <Traffic scope={scope} /> : <ExperienceChart scope={scope} />}
        </div>
        <Card className="min-w-0 gap-3 p-4 shadow-none">
          <h2 className="text-base font-semibold">{t(admin ? "topPeople" : "xpProgress")}</h2>
          {admin ? (
            <>
              <p className="text-xs text-muted-foreground">{t("allTime")}</p>
              {ranking.slice(0, 4).map((row) => (
                <div className="flex items-center gap-2 text-sm" key={row.id}>
                  <span className="w-4 text-xs text-muted-foreground tabular-nums">
                    {row.place}
                  </span>
                  <Avatar className="size-8">
                    <AvatarImage src={row.avatar} alt="" />
                    <AvatarFallback className="text-xs">{row.name.slice(0, 2)}</AvatarFallback>
                  </Avatar>
                  <span className="truncate">{row.name}</span>
                  <span className="ml-auto text-xs tabular-nums">
                    {row.total.toLocaleString(locale)}
                  </span>
                </div>
              ))}
              {!ranking.length && <p className="text-muted-foreground">{t("empty")}</p>}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {t("nextLevel", { level: player.level + 1 })}
              </p>
              <Progress
                aria-label={t("xpProgress")}
                value={
                  (100 * (player.total - player.base)) / Math.max(1, player.next - player.base)
                }
              />
              <p className="text-sm text-muted-foreground">
                {t("remainingXp", { count: Math.max(0, player.next - player.total) })}
              </p>
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            className="mt-auto max-md:min-h-12"
            onClick={() => select(admin ? "ranking" : "profile")}
          >
            {t(admin ? "viewRanking" : "toProfile")}
          </Button>
        </Card>
      </div>
      {admin && (
        <Setup promoted guild={scope.guildId} admin={admin} select={select} refresh={refresh} />
      )}
      {recent && (
        <Card className="gap-2 p-4 shadow-none">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{t("recentActivity")}</h2>
            <Button
              variant="outline"
              className="max-md:min-h-12"
              size="sm"
              onClick={() => select("audit")}
            >
              {t("audit")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("limitedHistory")}</p>
          {recent.length ? (
            recent.map((row, i) => (
              <div
                key={row.createdAt + i}
                className="flex flex-wrap justify-between gap-1 border-t border-border py-2 text-sm"
              >
                <span>
                  {labels[row.action] ?? row.action}
                  {row.actorId && (
                    <small className="ml-2">
                      {t("actor")} · {row.actorId}
                    </small>
                  )}
                </span>
                <time dateTime={row.createdAt} className="text-xs text-muted-foreground">
                  {new Date(row.createdAt).toLocaleString(locale, { timeZone: "UTC" })} UTC
                </time>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          )}
        </Card>
      )}
    </>
  );
}
