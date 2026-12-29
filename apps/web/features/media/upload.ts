import { z } from "zod";
import { QueryObserver, type QueryClient } from "@tanstack/react-query";
import type { MediaPurpose } from "@fernn/contract";
import type { Scope } from "@/features/dashboard/api";
import { measure } from "@/lib/http/metrics";
import { postJSON } from "@/lib/http/client";
import { sendToBlob } from "@/lib/http/blob";
import { ApiError } from "@/lib/http/errors";

export type Upload = Scope & { purpose: MediaPurpose; revision: number };
export type Phase = "authorizingImage" | "sendingImage" | "processingImage";
const authorization = z.object({ id: z.uuid(), token: z.string().min(1) });
const status = z.object({ ready: z.boolean() });
export function validFile(file: File) {
  return (
    file.size >= 512 &&
    file.size <= 5242880 &&
    /\.(jpe?g|png|webp|gif)$/i.test(file.name) &&
    /^image\/(jpeg|png|gif|webp)$/.test(file.type)
  );
}
export async function waitForUpload(
  client: QueryClient,
  { actorId, guildId, purpose, revision }: Upload,
  id: string,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const queryKey = ["upload", actorId, guildId, purpose, revision, id] as const;
  const observer = new QueryObserver(client, {
    queryKey,
    retry: false,
    networkMode: "always",
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: (query) =>
      query.state.data === true || query.state.dataUpdateCount >= 12 || query.state.error
        ? false
        : Math.min(query.state.dataUpdateCount * 650, 3000) || 650,
    queryFn: async ({ signal: inner }) => {
      const response = await measure("status", () =>
        postJSON(
          `media/${guildId}`,
          { operation: "status", id, purpose, revision },
          AbortSignal.any([inner, signal]),
          actorId,
        ),
      );
      return status.parse(response).ready;
    },
  });
  try {
    await new Promise<void>((resolve, reject) => {
      function stop() {
        reject(
          new ApiError(
            signal.reason instanceof Error && signal.reason.name === "TimeoutError"
              ? "timeout"
              : "cancelled",
          ),
        );
      }
      signal.addEventListener("abort", stop, { once: true });
      observer.subscribe((result) => {
        if (
          result.isError ||
          (result.isSuccess &&
            (result.data ||
              (result.dataUpdatedAt && client.getQueryState(queryKey)!.dataUpdateCount >= 12)))
        ) {
          signal.removeEventListener("abort", stop);
          if (result.isError) reject(result.error);
          else if (result.data) resolve();
          else reject(new ApiError("unavailable"));
        }
      });
    });
  } finally {
    observer.destroy();
    client.removeQueries({ queryKey, exact: true });
  }
}
export async function uploadImage(
  client: QueryClient,
  input: Upload,
  file: File,
  signal: AbortSignal,
  phase: (value: Phase) => void,
) {
  if (!validFile(file)) throw new ApiError("invalid");
  signal.throwIfAborted();
  const { guildId, purpose, revision } = input;
  phase("authorizingImage");
  const { id, token } = authorization.parse(
    await measure("upload", () =>
      postJSON(
        `media/${guildId}`,
        { operation: "upload", purpose, revision },
        signal,
        input.actorId,
      ),
    ),
  );
  phase("sendingImage");
  await sendToBlob(file, token, signal);
  phase("processingImage");
  await waitForUpload(client, input, id, signal);
  return id;
}
