"use client";
import dynamic from "next/dynamic";
import { CalendarDateLineDuotone } from "@icons-d2/react/icons/calendar-date-line-duotone";
import { CheckLineDuotone } from "@icons-d2/react/icons/check-line-duotone";
import { FolderUpLineDuotone } from "@icons-d2/react/icons/folder-up-line-duotone";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { requestDashboard, type Scope } from "./api";
import { apiError, ApiError, asFailure } from "@/lib/http/errors";
import { exportKey } from "./queries";
import { revoke } from "./use-dashboard";
import { useLocale, useTranslations } from "next-intl";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { DailyActivity, History } from "@fernn/contract";
import { downloadCsv } from "./csv";
import { presets, inPeriod, dateKey, label } from "./period";
import { usePeriod, changePeriod } from "./use-period";
const CalendarRange = dynamic(() => import("./calendar-range"), {
  loading: () => <Skeleton className="h-72" />,
});
export function PeriodPicker({
  values,
  scope,
  server,
}: {
  values: DailyActivity[] | History[];
  scope: Scope;
  server: boolean;
}) {
  const [custom, setCustom] = useState(false),
    [open, setOpen] = useState(false);
  const t = useTranslations(),
    locale = useLocale(),
    p = usePeriod();
  const dates = label(p, locale) + " · UTC";
  const filtered = inPeriod<DailyActivity | History>(values, p);
  function apply(value: string) {
    changePeriod(value);
    setOpen(false);
  }
  const client = useQueryClient();
  const [task, setTask] = useState<AbortController | null>(null);
  useEffect(
    () => () => task?.abort(),
    [task, scope.guildId, scope.actorId, p.start, p.end, server],
  );
  async function exportDays() {
    if (task) return;
    const controller = new AbortController();
    setTask(controller);
    try {
      const confirmed = await client.fetchQuery({
        queryKey: exportKey(scope, server, p),
        staleTime: 0,
        gcTime: 0,
        retry: false,
        networkMode: "always",
        queryFn: async ({ signal }) => {
          const fresh = await requestDashboard(
            scope,
            { kind: "read" },
            AbortSignal.any([signal, controller.signal]),
          );
          const days = server ? fresh.admin?.activity : fresh.history;
          if (!days) throw new ApiError("denied");
          return inPeriod<DailyActivity | History>(days, p);
        },
      });
      if (controller.signal.aborted) return;
      if (!confirmed.length) throw new ApiError("conflict");
      const fields = server
        ? [t("messages"), t("voiceEntries"), t("joins"), t("leaves")]
        : [t("chat"), t("audio")];
      downloadCsv((server ? "activity-" : "xp-") + dateKey(p.start) + "-" + dateKey(p.end - 1), [
        [t("dayDate"), ...fields],
        ...confirmed.map((d) => [
          dateKey(d.day),
          ...("messages" in d
            ? [d.messages, d.voiceEntries, d.joins, d.leaves]
            : [d.chat, d.voice]),
        ]),
      ]);
    } catch (error) {
      if (!controller.signal.aborted) {
        if (asFailure(error) === "denied") revoke(client, scope, apiError(error));
        toast.error(t("retryRefresh"));
      }
    } finally {
      setTask(null);
    }
  }
  return (
    <>
      <Popover
        open={open}
        onOpenChange={(v) => {
          setCustom(false);
          setOpen(v);
        }}
      >
        <PopoverTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            aria-label={t("dataWindow") + " · " + dates}
            title={dates}
            className="max-lg:size-8 max-lg:p-0"
          >
            <CalendarDateLineDuotone />
            <span className="max-lg:hidden">{dates}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="max-h-[80dvh] max-w-[calc(100vw-16px)] overflow-auto border-border p-2"
        >
          <p className="px-2 py-1 text-xs text-muted-foreground">{dates}</p>
          {custom ? (
            <CalendarRange apply={apply} />
          ) : (
            <>
              {Object.entries(presets).map(([value, key]) => (
                <Button
                  key={key}
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => apply(value)}
                >
                  {t(key)}
                  {p.key === value && <CheckLineDuotone className="ml-auto" />}
                </Button>
              ))}
              <Button
                size="sm"
                variant="ghost"
                className="w-full justify-start"
                onClick={() => setCustom(true)}
              >
                {t("customPeriod")}
              </Button>
            </>
          )}
        </PopoverContent>
      </Popover>
      <Button
        aria-label={t("downloadCsv")}
        variant="outline"
        size="sm"
        className="max-lg:size-8 max-lg:p-0"
        disabled={!filtered.length || !!task}
        onClick={() => void exportDays()}
      >
        <FolderUpLineDuotone />
        <span className="max-lg:hidden">{t("downloadCsv")}</span>
      </Button>
    </>
  );
}
