"use client";
import { useMutation, useQuery, useQueryClient, useIsMutating } from "@tanstack/react-query";
import type { Reply, Snapshot } from "@fernn/contract";
import { useEffect } from "react";
import { ApiError, apiError, asFailure } from "@/lib/http/errors";
import { useDashboardStore } from "@/stores/dashboard";
import { requestDashboard, type Scope, type WriteAction } from "./api";
import { canRead, dashboardKey, dashboardOptions, writeKey } from "./queries";

export function useDashboard(scope: Scope, installed: boolean) {
  const store = useDashboardStore();
  const client = useQueryClient();
  const uploading = useIsMutating({ mutationKey: ["media", scope.actorId, scope.guildId] });
  const busy = useIsMutating({ mutationKey: writeKey(scope) }) + uploading > 0;
  const { guildId, actorId } = scope;
  const query = useQuery({
    ...dashboardOptions(scope),
    enabled: (query) => {
      const error = query.state.error;
      if (!installed || busy) return false;
      if (error instanceof ApiError && (error.code === "unauthorized" || error.code === "denied"))
        return false;
      return true;
    },
  });
  const error = query.error ? apiError(query.error) : null;
  const revoked = error?.code === "denied" || error?.code === "unauthorized";
  const data = revoked ? undefined : query.data;
  useEffect(() => {
    if (!installed) return;
    if (revoked) store.getState().drop(guildId);
    else if (data && !data.admin) store.getState().dropAdmin(guildId);
    if (revoked && query.data)
      client.removeQueries({ queryKey: dashboardKey({ actorId, guildId }), exact: true });
    if (error?.code === "unauthorized") window.location.reload();
  }, [revoked, data, query.data, client, store, guildId, actorId, error?.code, installed]);
  return {
    data,
    error,
    busy,
    loading: query.isFetching,
    refresh: () => {
      if (!busy) void query.refetch({ cancelRefetch: false });
    },
    updatedAt: query.dataUpdatedAt,
  };
}

export function useDashboardMutation(scope: Scope) {
  const client = useQueryClient();
  const store = useDashboardStore();
  const key = dashboardKey(scope);
  const mutation = useMutation({
    mutationKey: writeKey(scope),
    mutationFn: async (action: WriteAction) => {
      if (!navigator.onLine) throw new ApiError("network");
      return requestDashboard(scope, action);
    },
    onMutate: async () => {
      await client.cancelQueries({ queryKey: key, exact: true });
    },
    onSuccess: async (data: Snapshot) => {
      await client.cancelQueries({ queryKey: key, exact: true });
      if (client.getQueryState(key)) client.setQueryData(key, data);
    },
    onError: async (error, request) => {
      const { code } = apiError(error);
      if (code === "denied" || code === "unauthorized") {
        store.getState().drop(scope.guildId);
        client.removeQueries({ queryKey: key, exact: true });
        if (code === "unauthorized") window.location.reload();
      } else if (
        code === "conflict" ||
        code === "timeout" ||
        code === "network" ||
        code === "unavailable"
      ) {
        if (request.kind === "moderate" && request.operationId && code !== "conflict") {
          client.setQueryData<Snapshot>(key, (old) => {
            if (!old?.admin) return old;
            return {
              ...old,
              admin: {
                ...old.admin,
                operation: {
                  operationId: request.operationId,
                  action: request.operation,
                  targetId: request.target,
                  status: "unknown",
                  actorId: scope.actorId,
                  createdAt: new Date().toISOString(),
                },
              },
            };
          });
        } else await client.invalidateQueries({ queryKey: key, refetchType: "none" });
      }
    },
  });
  async function save(request: WriteAction): Promise<Reply> {
    if (!canRead(client, scope)) return { ok: false, error: "conflict" };
    try {
      return { ok: true, data: await mutation.mutateAsync(request) };
    } catch (error) {
      return { ok: false, error: asFailure(error) };
    } finally {
      mutation.reset();
    }
  }
  return { save, pending: mutation.isPending };
}
