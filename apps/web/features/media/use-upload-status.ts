"use client";
import { useIsMutating } from "@tanstack/react-query";
import type { Scope } from "@/features/dashboard/api";
export const uploadKey = ({ actorId, guildId }: Scope) => ["media", actorId, guildId] as const;

// Observe the whole lifecycle, including authorization and waiting for verification.
export function useUploadStatus(scope: Scope) {
  const count = useIsMutating({ mutationKey: uploadKey(scope), exact: true });
  return count > 0;
}
