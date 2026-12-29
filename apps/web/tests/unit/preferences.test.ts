import { it, expect, vi } from "vitest";
import { createPreferences } from "@/stores/preferences";

it.each([
  ["{", false],
  ['{"version":0,"state":{"compact":true,"token":"invalid"}}', true],
  ['{"version":1,"state":{"compact":"yes"}}', false],
  ['{"version":1,"state":{"compact":true}}', true],
] as const)("hydrates only validated preferences", async (value, expected) => {
  const target = { getItem: () => value, setItem: vi.fn(), removeItem: vi.fn() };
  const store = createPreferences(target);
  expect(store.getState().compact).toBe(false);
  await store.persist.rehydrate();
  expect(store.getState().compact).toBe(expected);
  expect(Object.keys(store.getState())).toEqual(["compact", "setCompact"]);
  store.getState().setCompact(!expected);
  expect(target.setItem).toHaveBeenLastCalledWith(
    "fernn.dashboard.preferences",
    JSON.stringify({ state: { compact: !expected }, version: 1 }),
  );
});
it("works in memory with browser storage disabled", async () => {
  const store = createPreferences();
  await store.persist.rehydrate();
  store.getState().setCompact(true);
  expect(store.getState().compact).toBe(true);
});
