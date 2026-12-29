"use client";
import { useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { type CaseEntry, type Snapshot, action } from "@fernn/contract";
import { requestDashboard, type Scope } from "@/features/dashboard/api";
import { dashboardKey, writeKey } from "@/features/dashboard/queries";
import { ApiError, asFailure } from "@/lib/http/errors";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
export const statusLabels = {
  pending: "operationPending",
  done: "operationDone",
  failed: "operationFailed",
  unknown: "operationUnknown",
} as const;
export function usePendingModeration(scope: Scope) {
  const operations = useMutationState({
    filters: { mutationKey: writeKey(scope), status: "pending" },
    select: ({ state }): CaseEntry | undefined => {
      const parsed = action.safeParse(state.variables);
      if (!parsed.success || parsed.data.kind !== "moderate") return;
      return {
        operationId: parsed.data.operationId,
        status: "pending",
        action: parsed.data.operation,
        targetId: parsed.data.target,
        actorId: scope.actorId,
        createdAt: new Date(state.submittedAt).toISOString(),
      };
    },
  });
  return operations.filter((entry): entry is CaseEntry => !!entry);
}
export function mergeCases(confirmed: CaseEntry[], pending: CaseEntry[], result?: CaseEntry) {
  const seen = new Set<string>();
  return [...pending, ...(result ? [result] : []), ...confirmed]
    .reverse()
    .filter((entry) => {
      const key = entry.operationId ?? entry.id;
      if (!key) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .reverse();
}
export function useModerationHistory(scope: Scope, admin: NonNullable<Snapshot["admin"]>) {
  const pending = usePendingModeration(scope);
  return mergeCases(admin.cases, pending, admin.operation);
}
export function CaseStatus({ entry, scope }: { entry: CaseEntry; scope: Scope }) {
  const t = useTranslations();
  const client = useQueryClient();
  const operationId = entry.operationId;
  const result = useQuery({
    queryKey: ["case", scope.actorId, scope.guildId, operationId],
    queryFn: async ({ signal }) => {
      const response = await requestDashboard(scope, { kind: "read", operationId }, signal);
      if (!response.admin) throw new ApiError("denied");
      return response.admin?.operation?.operationId === operationId
        ? (response.admin?.operation ?? null)
        : null;
    },
    gcTime: 0,
    enabled: false,
    retry: false,
  });
  const row = entry.status === "done" || entry.status === "failed" ? entry : (result.data ?? entry);
  const status = row.status ?? "done";
  const unresolved = status === "unknown" || status === "pending";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={status === "failed" ? "destructive" : "secondary"}>
        {t(statusLabels[status])}
      </Badge>
      {row.notificationFailed && <small>{t("notificationFailed")}</small>}
      {unresolved && operationId && (
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={result.isFetching}
            onClick={() => {
              void result.refetch({ cancelRefetch: false }).then(({ data, error }) => {
                if (error && asFailure(error) === "denied") {
                  client.removeQueries({ queryKey: dashboardKey(scope) });
                  window.location.reload();
                } else if (data) {
                  client.setQueryData<Snapshot>(dashboardKey(scope), (old) => {
                    if (!old?.admin) return old;
                    return {
                      ...old,
                      admin: {
                        ...old.admin,
                        cases: old.admin.cases.map((r) =>
                          r.operationId === operationId ? data : r,
                        ),
                        operation: data,
                      },
                    };
                  });
                }
              });
            }}
          >
            {t("checkOperation")}
          </Button>
          {result.error && <small role="alert">{t(asFailure(result.error))}</small>}
          {(status === "unknown" || result.data === null) && <small>{t("verifyDiscord")}</small>}
        </>
      )}
    </div>
  );
}
