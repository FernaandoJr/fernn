import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { requestDashboard, type Scope } from "./api";
import { ApiError } from "@/lib/http/errors";
export const dashboardKey = ({ actorId, guildId }: Scope) =>
  ["dashboard", actorId, guildId, "snapshot"] as const;
export function exportKey(
  { actorId, guildId }: Scope,
  server: boolean,
  range: { start: number; end: number },
) {
  return [
    "export",
    actorId,
    guildId,
    server ? "activity" : "xp",
    range.start,
    range.end,
    "UTC",
  ] as const;
}
export const writeKey = ({ actorId, guildId }: Scope) => ["write", actorId, guildId] as const;
export function canWrite(client: QueryClient, scope: Scope) {
  return client.isMutating({ mutationKey: writeKey(scope) }) === 0;
}
export function deferred(error: unknown) {
  return error instanceof ApiError && !!error.retryAt && error.retryAt > Date.now();
}
export function dashboardOptions(scope: Scope) {
  return queryOptions({
    queryKey: dashboardKey(scope),
    queryFn: ({ signal }) => requestDashboard(scope, { kind: "read" }, signal),
    retry: false,
    refetchOnMount: (q) => !deferred(q.state.error),
    refetchOnReconnect: (q) => !deferred(q.state.error),
    refetchOnWindowFocus: (q) => !deferred(q.state.error),
    staleTime: 30_000,
    gcTime: 300_000,
    refetchInterval: (query) => {
      const error = query.state.error;
      if (error instanceof ApiError) {
        if (error.code === "denied" || error.code === "unauthorized") return false;
        if (error.retryAt) return Math.max(1000, error.retryAt - Date.now());
      }
      return 60_000;
    },
  });
}
