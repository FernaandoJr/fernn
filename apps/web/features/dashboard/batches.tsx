"use client";
import { useState, type ReactNode, Fragment } from "react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Snapshot } from "@fernn/contract";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requestDashboard, type Scope } from "./api";
import { useSlice } from "./selectors";
import { revoke } from "./use-dashboard";
import { ApiError, asFailure, apiError } from "@/lib/http/errors";
import { dashboardKey } from "./queries";
type Source = "ranking" | "audit" | "cases" | "notices" | "reactions";
export function Batches({
  scope,
  source,
  children,
}: {
  scope: Scope;
  source: Source;
  children: (data: Snapshot, authorize: () => Promise<boolean>, first: boolean) => ReactNode;
}) {
  const t = useTranslations();
  const [index, setIndex] = useState(0);
  const client = useQueryClient(),
    initial = useSlice(scope, (s) => s);
  const allowed = source === "ranking" || !!initial?.admin;
  async function read(signal?: AbortSignal) {
    try {
      const fresh = await requestDashboard(
        scope,
        { kind: "read", ...(source !== "reactions" && { page: { source, index } }) },
        signal,
      );
      if (!fresh.admin && source !== "ranking") throw new ApiError("denied");
      return fresh;
    } catch (err) {
      if (!signal?.aborted && ["denied", "unauthorized"].includes(asFailure(err)))
        revoke(client, scope, apiError(err));
      throw err;
    }
  }
  const page = useQuery({
    queryKey: ["batch", scope.actorId, scope.guildId, source, index, !!initial?.admin],
    queryFn: ({ signal }) => read(signal),
    enabled: allowed && index > 0,
    gcTime: 0,
    retry: false,
  });
  if (!allowed || !initial) return null;
  const data = index ? page.data : initial;
  const more =
    source === "ranking"
      ? (data?.rankingSize ?? 0) > (index + 1) * 10
      : source === "cases"
        ? data?.admin?.moreCases
        : source === "audit"
          ? data?.admin?.moreAudit
          : source === "notices"
            ? data?.admin?.inbox?.more
            : false;
  async function authorize() {
    if (!navigator.onLine || !data) return false;
    const fresh = await read();
    const active = client.getQueryData<Snapshot>(dashboardKey(scope));
    if (!active || (!active.admin && source !== "ranking")) return false;
    const records = (s: Snapshot) =>
      source === "ranking" ? s.ranking : source === "notices" ? null : s.admin?.[source];
    return JSON.stringify(records(fresh)) === JSON.stringify(records(data));
  }
  return (
    <>
      <Fragment key={index}>
        {data ? (
          children(data, authorize, index === 0)
        ) : page.isError ? (
          <Button variant="outline" onClick={() => void page.refetch()}>
            {t("retryRefresh")}
          </Button>
        ) : (
          <Skeleton className="h-40" aria-busy />
        )}
      </Fragment>
      {(!!more || index > 0) && (
        <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
          <span className="mr-auto">
            {t("browsePage", { page: index + 1 })}
            {source === "ranking" && data?.rankingSize !== undefined
              ? " · " + data.rankingSize
              : ""}
          </span>
          <Button size="sm" variant="outline" disabled={!index} onClick={() => setIndex(index - 1)}>
            {t("fetchPrevious")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!more || index >= 9999}
            onClick={() => setIndex(index + 1)}
          >
            {t("fetchNext")}
          </Button>
        </div>
      )}
    </>
  );
}
