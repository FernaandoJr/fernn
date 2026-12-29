import axios from "axios";
import { replyError, type Reply } from "@fernn/contract";

export type Failure = Extract<Reply, { ok: false }>["error"];
export type ErrorCode =
  Failure | "unauthorized" | "notFound" | "timeout" | "network" | "cancelled" | "malformed";
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status?: number,
    readonly retryAt?: number,
  ) {
    super(code);
    this.name = "ApiError";
  }
}
const statuses: Partial<Record<number, ErrorCode>> = {
  400: "invalid",
  401: "unauthorized",
  403: "denied",
  404: "notFound",
  409: "conflict",
  429: "limited",
  503: "unavailable",
};
export function httpError(status: number, body: unknown, retryAfter?: unknown) {
  const error = replyError.safeParse(
    body && typeof body === "object" && "error" in body ? body.error : undefined,
  );
  const code = statuses[status] ?? (error.success ? error.data : "unavailable");
  let retryAt: number | undefined;
  if (code === "limited") {
    const value = typeof retryAfter === "string" ? retryAfter : "";
    const date = /^\d+$/.test(value) ? Date.now() + Number(value) * 1000 : Date.parse(value);
    retryAt = Number.isFinite(date) && date > Date.now() ? date : Date.now() + 60_000;
  }
  return new ApiError(code, status, retryAt);
}
export function apiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (axios.isCancel(error) || (error instanceof Error && error.name === "AbortError"))
    return new ApiError("cancelled");
  if (error instanceof Error && error.name === "TimeoutError") return new ApiError("timeout");
  if (axios.isAxiosError<unknown>(error)) {
    if (error.response)
      return httpError(
        error.response.status,
        error.response.data,
        error.response.headers["retry-after"],
      );
    if (error.code === "ETIMEDOUT" || error.code === "ECONNABORTED") return new ApiError("timeout");
    if (error.code === "ERR_NETWORK" || !error.response) return new ApiError("network");
  }
  return new ApiError("unavailable");
}
export function readMessage(error: unknown) {
  const { code } = apiError(error);
  if (code === "notFound") return "resourceMissing";
  if (code === "network" || code === "timeout") return "readInterrupted";
  return asFailure(error);
}
export function writeMessage(error: Failure, kind: string) {
  if (error === "limited" || error === "denied") return ""; // The dashboard owns access and rate-limit alerts.
  if (error !== "unavailable") return error;
  if (!navigator.onLine) return "offlineSave";
  return kind === "reaction" || kind === "moderate" ? "verifyDiscord" : "writeUnknown";
}
export function asFailure(error: unknown): Failure {
  const { code } = apiError(error);
  if (code === "unauthorized") return "denied";
  const parsed = replyError.safeParse(code);
  return parsed.success ? parsed.data : "unavailable";
}
