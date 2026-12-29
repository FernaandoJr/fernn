"use client";
import { useQuery, useMutationState } from "@tanstack/react-query";
import { action, type Snapshot } from "@fernn/contract";
import type { Scope } from "./api";
import { dashboardOptions, writeKey } from "./queries";

// Only the dashboard observer owns the polling interval and focus/reconnect policy.
export function useSlice<T>(scope: Scope, select: (data: Snapshot) => T) {
  return useQuery({ ...dashboardOptions(scope), enabled: false, refetchInterval: false, select })
    .data;
}
const ranking = (data: Snapshot) => data.ranking;
const activity = (data: Snapshot) => data.history;
const stats = (data: Snapshot) => data.admin?.activity;
const experience = (data: Snapshot) => ({ server: data.server, player: data.player });
const profile = (data: Snapshot) => ({
  player: data.player,
  card: data.personal.card,
  hasImage: data.media?.card,
});
const permissions = (data: Snapshot) => !!data.admin;
export const useGuildPermissions = (scope: Scope) => useSlice(scope, permissions);
export const useRanking = (scope: Scope) => useSlice(scope, ranking);
export const useStatistics = (scope: Scope) => useSlice(scope, stats);
export const useActivityHistory = (scope: Scope) => useSlice(scope, activity);
export const useExperience = (scope: Scope) => useSlice(scope, experience);
export const useProfile = (scope: Scope) => {
  const confirmed = useSlice(scope, profile);
  const pending = useMutationState({
    filters: { mutationKey: writeKey(scope), status: "pending" },
    select: (mutation) => {
      const parsed = action.safeParse(mutation.state.variables);
      if (parsed.success && parsed.data.kind === "card") return parsed.data;
    },
  }).at(-1);
  if (!confirmed || !pending) return confirmed;
  return {
    ...confirmed,
    card: { ...confirmed.card, theme: pending.theme, accent: pending.accent },
    hasImage: pending.image === null ? false : confirmed.hasImage,
  };
};
