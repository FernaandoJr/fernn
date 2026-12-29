// @vitest-environment jsdom
import { StrictMode, type ReactNode } from "react";
import { afterEach, it, expect, vi } from "vitest";
import { renderHook, act, cleanup, waitFor } from "@testing-library/react";
import { focusManager, onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "@/lib/query/client";
import { ApiError } from "@/lib/http/errors";
import { postJSON } from "@/lib/http/client";
import { useDashboard, useDashboardMutation } from "@/features/dashboard/use-dashboard";
import {
  useActivityHistory,
  useExperience,
  useProfile,
  useRanking,
  useGuildPermissions,
  useStatistics,
} from "@/features/dashboard/selectors";
import { dashboardKey, exportKey } from "@/features/dashboard/queries";
import { DashboardStoreProvider, useDashboardStore } from "@/stores/dashboard";
import { dashboardData } from "../fixtures/dashboard";
vi.mock("@/lib/http/client", () => ({ postJSON: vi.fn() }));
const send = vi.mocked(postJSON);
const data = dashboardData();
const scope = { actorId: data.player.id, guildId: data.server.id };
const other = { ...scope, guildId: "923456789012345678" };
const card = { ...data.personal.card, accent: "#ff0022" };
const next = { ...data, personal: { ...data.personal, card: { ...card, revision: 2 } } };
const key = dashboardKey(scope);
const clients = new Set<ReturnType<typeof createQueryClient>>();
function setup() {
  const client = createQueryClient();
  clients.add(client);
  client.setQueryData(key, data);
  const hook = renderHook(
    (id: typeof scope) => ({
      query: useDashboard(id, true),
      store: useDashboardStore(),
      action: useDashboardMutation(id, "card"),
      profile: useProfile(id),
      history: useActivityHistory(id),
      stats: useStatistics(id),
      ranking: useRanking(id),
      xp: useExperience(id),
      admin: useGuildPermissions(id),
    }),
    {
      initialProps: scope,
      wrapper: ({ children }: { children: ReactNode }) => (
        <StrictMode>
          <QueryClientProvider client={client}>
            <DashboardStoreProvider>{children}</DashboardStoreProvider>
          </QueryClientProvider>
        </StrictMode>
      ),
    },
  );
  return { client, ...hook };
}
afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  for (const c of clients) c.clear();
  clients.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  send.mockReset();
});
it("shares six slices, cancels an earlier read, rejects a second submit and ignores a late response", async () => {
  const { result, client } = setup();
  expect(result.current.stats).toEqual(data.admin?.activity);
  expect(result.current.history).toEqual(data.history);
  expect(result.current.xp?.player).toEqual(data.player);
  expect(result.current.ranking).toEqual(data.ranking);
  expect(result.current.admin).toBe(true);
  const read = Promise.withResolvers<unknown>(),
    write = Promise.withResolvers<unknown>();
  send.mockReturnValueOnce(read.promise).mockReturnValueOnce(write.promise);
  act(() => result.current.query.refresh());
  const task = result.current.action.save(card);
  await expect(result.current.action.save(card)).resolves.toEqual({ ok: false, error: "conflict" });
  await waitFor(() => expect(result.current.profile?.card.accent).toBe(card.accent));
  expect(send.mock.calls[0]?.[2]?.aborted).toBe(true);
  expect(client.getQueryData(key)).toEqual(data);
  await act(async () => {
    write.resolve({ ok: true, data: next });
    await task;
    read.resolve({ ok: true, data });
  });
  await waitFor(() => expect(result.current.profile?.card.revision).toBe(2));
  expect(client.getQueryData(key)).toEqual(next);
  expect(send).toHaveBeenCalledTimes(2);
});
it("keeps the original server and its drafts when a delayed B read arrives after A → B → A", async () => {
  const { result, rerender, client } = setup();
  const later = Promise.withResolvers<unknown>();
  send.mockReturnValueOnce(later.promise);
  const draft = { base: card, changes: { accent: card.accent }, post: "newPost" };
  result.current.store.getState().mark(scope.guildId, "card", draft);
  rerender(other);
  expect(result.current.query.data).toBeUndefined();
  expect(result.current.admin).toBeUndefined();
  await waitFor(() => expect(send).toHaveBeenCalledOnce());
  rerender(scope);
  expect(result.current.query.data).toEqual(data);
  expect(send.mock.calls[0]?.[2]?.aborted).toBe(true);
  await act(async () => {
    later.resolve({
      ok: true,
      data: { ...data, admin: undefined, server: { ...data.server, id: other.guildId } },
    });
    await later.promise;
  });
  expect(result.current.admin).toBe(true);
  expect(client.getQueryData(key)).toEqual(data);
  expect(result.current.store.getState().drafts[scope.guildId]?.card).toBe(draft);
});
it("keeps later edits and isolates a write completing on another server", async () => {
  const { result, client, rerender } = setup();
  const draft = { base: card, changes: { accent: card.accent }, post: "newPost" };
  const mark = result.current.store.getState().mark;
  mark(scope.guildId, "card", draft);
  const reply = Promise.withResolvers<unknown>();
  send.mockReturnValueOnce(reply.promise);
  const task = result.current.action.save(card);
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  const newer = { ...draft, changes: { accent: "#abcdef" } };
  mark(scope.guildId, "card", newer);
  const second = { ...data, server: { ...data.server, id: other.guildId } };
  client.setQueryData(dashboardKey(other), second);
  rerender(other);
  await act(async () => {
    reply.resolve({ ok: true, data: next });
    await task;
  });
  expect(client.getQueryData(key)).toEqual(next);
  expect(result.current.query.data).toEqual(second);
  expect(result.current.store.getState().drafts[scope.guildId]?.card).toBe(newer);
});
it.each(["read", "write"])("purges cached data and drafts on denied %s", async (source) => {
  const { result, client } = setup();
  result.current.store
    .getState()
    .mark(scope.guildId, "card", { base: card, changes: { accent: card.accent }, post: "newPost" });
  const download = exportKey(scope, true, { start: 5, end: 12 });
  client.setQueryData(download, data.admin!.activity);
  expect(client.getQueryData(download)).toBeDefined();
  send.mockRejectedValueOnce(new ApiError("denied"));
  if (source === "read") act(() => result.current.query.refresh());
  else
    await act(async () => {
      await result.current.action.save(card);
    });
  await waitFor(() => expect(client.getQueryData(key)).toBeUndefined());
  expect(result.current.query.data).toBeUndefined();
  expect(result.current.store.getState().drafts).toEqual({});
  expect(client.getQueryData(download)).toBeUndefined();
  expect(send).toHaveBeenCalledTimes(1);
});
it("drops admin drafts while preserving personal changes", async () => {
  const { result } = setup();
  const { mark } = result.current.store.getState();
  const draft = { base: card, changes: { accent: card.accent }, post: "newPost" };
  mark(scope.guildId, "card", draft);
  mark(scope.guildId, "welcome", { ...draft, base: data.admin!.settings.welcome });
  send.mockResolvedValueOnce({ ok: true, data: { ...data, admin: undefined } });
  act(() => result.current.query.refresh());
  await waitFor(() => expect(result.current.admin).toBe(false));
  expect(result.current.store.getState().drafts[scope.guildId]).toEqual({ card: draft });
});
it("respects Retry-After for manual refresh and writes without discarding the previous view", async () => {
  const { result } = setup();
  send.mockRejectedValueOnce(new ApiError("limited", 429, Date.now() + 60000));
  act(() => result.current.query.refresh());
  await waitFor(() => expect(result.current.query.error?.code).toBe("limited"));
  act(() => result.current.query.refresh());
  expect(await result.current.action.save(card)).toEqual({ ok: false, error: "limited" });
  expect(result.current.query.data).toEqual(data);
  expect(send).toHaveBeenCalledTimes(1);
});
it("reconciles one timed-out configuration through a read, never a second write", async () => {
  const { result, client } = setup();
  send
    .mockRejectedValueOnce(new ApiError("timeout"))
    .mockResolvedValueOnce({ ok: true, data: next });
  await act(async () => {
    expect(await result.current.action.save(card)).toEqual({ ok: false, error: "unavailable" });
  });
  expect(send.mock.calls.map((row) => row[1])).toEqual([card, { kind: "read" }]);
  expect(client.getQueryData(key)).toEqual(next);
  expect(await result.current.action.save(card)).toEqual({ ok: false, error: "conflict" });
  expect(send).toHaveBeenCalledTimes(2);
});
it("blocks writes after losing a reaction response until a successful read", async () => {
  const { result } = setup();
  const reaction = {
    ...data.admin!.settings.reaction,
    emoji: "💜",
    title: "Group",
    role: data.admin!.roles[0]!.id,
    channel: data.admin!.channels[0]!.id,
  };
  send.mockRejectedValue(new ApiError("network"));
  await act(async () => {
    await result.current.action.save(reaction);
  });
  expect(await result.current.action.save(reaction)).toEqual({ ok: false, error: "conflict" });
  expect(send.mock.calls.filter((row) => row[1] === reaction)).toHaveLength(1);
});
it("prevents a stale revision from another administrator replacing a current setting", async () => {
  const { result, client } = setup();
  const latest = dashboardData();
  latest.admin!.settings.welcome.revision = 8;
  client.setQueryData(key, latest);
  expect(await result.current.action.save(data.admin!.settings.welcome)).toEqual({
    ok: false,
    error: "conflict",
  });
  expect(send).not.toHaveBeenCalled();
});
it("deduplicates focus, reconnect and refresh, then suspends polling in the background", async () => {
  vi.useFakeTimers();
  const { result } = setup();
  const promise = Promise.withResolvers<unknown>();
  send.mockReturnValueOnce(promise.promise).mockResolvedValue({ ok: true, data });
  await act(async () => {
    focusManager.setFocused(false);
    onlineManager.setOnline(false);
    await vi.advanceTimersByTimeAsync(65000);
  });
  expect(send).toHaveBeenCalledTimes(0);
  await act(async () => {
    onlineManager.setOnline(true);
    focusManager.setFocused(true);
    result.current.query.refresh();
    await vi.advanceTimersByTimeAsync(10);
  });
  expect(send).toHaveBeenCalledTimes(1);
  await act(async () => {
    promise.resolve({ ok: true, data });
    await vi.advanceTimersByTimeAsync(100);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60001);
  });
  expect(send).toHaveBeenCalledTimes(2);
});
it.each(["warn", "timeout", "untimeout"] as const)(
  "retains uncertain %s intent without replay after remount or reconnect",
  async (operation) => {
    const { result, client, unmount } = setup();
    const request = {
      kind: "moderate" as const,
      operation,
      minutes: 10,
      confirmed: true as const,
      operationId: crypto.randomUUID(),
      reason: "Sensitive",
      target: data.ranking[0]!.id,
    };
    send.mockRejectedValueOnce(new ApiError("timeout"));
    await act(async () => {
      await result.current.action.save(request);
    });
    expect(client.getQueryData(key)).toMatchObject({
      admin: { operation: { status: "unknown", operationId: request.operationId } },
    });
    expect(JSON.stringify(client.getQueryData(key))).not.toContain("Sensitive");
    unmount();
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    const fresh = setup();
    expect(fresh.result.current.query.data).toEqual(data);
    expect(send).toHaveBeenCalledTimes(1);
  },
);
it("does not queue an offline write", async () => {
  const { result } = setup();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  await act(async () => {
    expect((await result.current.action.save(card)).ok).toBe(false);
  });
  expect(send.mock.calls.some((call) => (call[1] as { kind: string }).kind !== "read")).toBe(false);
});
it("removes only the optimistic preview when a write is refused", async () => {
  const { result, client } = setup();
  const reply = Promise.withResolvers<unknown>();
  send.mockReturnValueOnce(reply.promise);
  const task = result.current.action.save(card);
  await waitFor(() => expect(result.current.profile?.card.accent).toBe(card.accent));
  await act(async () => {
    reply.resolve({ ok: false, error: "invalid" });
    await task;
  });
  await waitFor(() => expect(result.current.profile?.card.accent).toBeNull());
  expect(client.getQueryData(key)).toEqual(data);
  expect(send).toHaveBeenCalledTimes(1);
});
