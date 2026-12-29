import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/http/errors";
export function retryRead(failureCount: number, error: unknown) {
  return (
    failureCount < 1 &&
    error instanceof ApiError &&
    (error.code === "network" ||
      error.code === "timeout" ||
      error.status === 500 ||
      error.status === 503)
  );
}
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 300_000,
        refetchIntervalInBackground: false,
        retry: retryRead,
      },
      mutations: { retry: false, networkMode: "always", gcTime: 0 },
    },
  });
}
