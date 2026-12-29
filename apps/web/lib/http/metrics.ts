import { apiError } from "./errors";
import type { Action, MediaRequest } from "@fernn/contract";

type Operation =
  Action["kind"] | MediaRequest["operation"] | "guilds" | "blob" | "login" | "logout";
type Counter = {
  attempts: number;
  completed: number;
  totalMs: number;
  limited: number;
  serverErrors: number;
  conflicts: number;
  cancelled: number;
  uncertain: number;
  failed: number;
  network: number;
};
const counters = new Map<Operation, Counter>();
export function requestMetrics() {
  return Array.from(counters, ([operation, values]) => ({ operation, ...values }));
}
export async function measure<T>(
  operation: Operation,
  request: () => Promise<T>,
  uncertain?: (result: T) => boolean,
) {
  let counter = counters.get(operation);
  if (!counter) {
    counter = {
      attempts: 0,
      completed: 0,
      totalMs: 0,
      limited: 0,
      serverErrors: 0,
      conflicts: 0,
      cancelled: 0,
      uncertain: 0,
      failed: 0,
      network: 0,
    };
    counters.set(operation, counter);
  }
  counter.attempts++;
  const start = performance.now();
  try {
    const value = await request();
    counter.completed++;
    if (uncertain?.(value)) counter.uncertain++;
    return value;
  } catch (error) {
    const { code, status } = apiError(error);
    if (code === "cancelled") counter.cancelled++;
    else counter.failed++;
    if (code === "limited") counter.limited++;
    if (code === "conflict") counter.conflicts++;
    if (status && status >= 500) counter.serverErrors++;
    if (code === "network" || code === "timeout") counter.network++;
    if (
      !["read", "guilds", "login", "logout", "status", "preview", "blob", "upload"].includes(
        operation,
      ) &&
      ["network", "timeout", "unavailable", "malformed"].includes(code)
    )
      counter.uncertain++;
    throw error;
  } finally {
    counter.totalMs += Math.round(performance.now() - start);
  }
}
