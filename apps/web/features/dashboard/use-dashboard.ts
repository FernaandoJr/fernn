"use client";
import { useMutation, useQuery, useQueryClient, useIsMutating } from "@tanstack/react-query";
import type { Reply, Snapshot } from "@fernn/contract";
import { useEffect } from "react";
import { ApiError, apiError, asFailure } from "@/lib/http/errors";
import { useDashboardStore } from "@/stores/dashboard";
import { requestDashboard, type Scope, type WriteAction } from "./api";
import { deferred, canWrite, dashboardKey, dashboardOptions, writeKey } from "./queries";

export function revoke(client: ReturnType<typeof useQueryClient>, scope: Scope, error: ApiError) {
  const query = client.getQueryCache().find({ queryKey: dashboardKey(scope), exact: true });
  // Purge the payload without immediately remounting an enabled observer.
  if (query && (query.state.data || query.state.error !== error)) {
    query.setState({ data: undefined, dataUpdatedAt: 0, status: "error", error });
  }
  client.removeQueries({ queryKey: ["case", scope.actorId, scope.guildId] });
}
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
    else if (data && !data.admin) {
      store.getState().dropAdmin(guildId);
      client.removeQueries({ queryKey: ["case", actorId, guildId] });
    }
    if (revoked && error) revoke(client, { actorId, guildId }, error);
    if (error?.code === "unauthorized") window.location.reload();
  }, [revoked, data, query.data, client, store, guildId, actorId, error, installed]);
  return {
    data,
    error,
    busy,
    loading: query.isFetching,
    refresh: () => {
      if (!busy && !deferred(error) && installed) void query.refetch({ cancelRefetch: false });
    },
    updatedAt: query.dataUpdatedAt,
  };
}

export function useDashboardMutation(scope: Scope, operation: string) {
  const client = useQueryClient();
  const store = useDashboardStore();
  const key = dashboardKey(scope);
  const mutation = useMutation({
    mutationKey: [...writeKey(scope), operation],
    mutationFn: async (action: WriteAction) => {
      if (!navigator.onLine) throw new ApiError("network");
      return requestDashboard(scope, action);
    },
    onMutate: async (request) => {
      const draft =
        request.kind !== "moderate"
          ? store.getState().drafts[scope.guildId]?.[request.kind]
          : undefined;
      await client.cancelQueries({ queryKey: key, exact: true });
      return draft;
    },
    onSuccess: async (data: Snapshot, request, draft) => {
      await client.cancelQueries({ queryKey: key, exact: true });
      if (client.getQueryState(key)) {
        client.setQueryData(key, data);
        const state = store.getState();
        if (!data.admin) state.dropAdmin(scope.guildId);
        if (
          request.kind !== "moderate" &&
          draft &&
          draft === state.drafts[scope.guildId]?.[request.kind]
        ) {
          state.mark(scope.guildId, request.kind, undefined);
        }
      }
    },
    onError: async (error, request) => {
      const failure = apiError(error);
      const { code } = failure;
      if (code === "limited") {
        const query = client.getQueryCache().find({ queryKey: key, exact: true });
        query?.setState({ error: failure, status: "error" });
        return;
      }
      if (code === "denied" || code === "unauthorized") {
        store.getState().drop(scope.guildId);
        revoke(client, scope, apiError(error));
        if (code === "unauthorized") window.location.reload();
      } else if (
        code === "conflict" ||
        code === "timeout" ||
        code === "network" ||
        code === "malformed" ||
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
        } else if (client.getQueryState(key)) {
          await client.invalidateQueries({ queryKey: key, refetchType: "none" });
          if (navigator.onLine && client.getQueryState(key)) {
            await client.fetchQuery(dashboardOptions(scope)).catch(() => undefined);
          }
        }
      }
    },
  });
  async function save(request: WriteAction): Promise<Reply> {
    const current = client.getQueryState<Snapshot>(key);
    if (deferred(current?.error)) return { ok: false, error: "limited" };
    if (!current?.data) return { ok: false, error: "denied" };
    if (current.isInvalidated) return { ok: false, error: "conflict" };
    if ("revision" in request) {
      const saved =
        request.kind === "card"
          ? current.data.personal.card
          : current.data.admin?.settings[request.kind];
      if (!saved) return { ok: false, error: "denied" };
      if (saved.revision !== request.revision) return { ok: false, error: "conflict" };
    }
    if (!navigator.onLine) return { ok: false, error: "unavailable" };
    if (!canWrite(client, scope)) return { ok: false, error: "conflict" };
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
