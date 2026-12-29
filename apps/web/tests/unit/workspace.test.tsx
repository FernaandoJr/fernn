// @vitest-environment jsdom
import { it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  act,
  render,
  fireEvent,
  screen,
  cleanup,
  renderHook,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import pt from "@/messages/pt-BR/common.json";
import { dashboardData } from "../fixtures/dashboard";
import { dashboardKey } from "@/features/dashboard/queries";
import { DashboardStoreProvider } from "@/stores/dashboard";
import { PreferencesProvider } from "@/stores/preferences";
import * as api from "@/features/dashboard/api";
import * as csv from "@/features/dashboard/csv";
import { ApiError } from "@/lib/http/errors";
import { AuditTable } from "@/features/moderation/history";
import { Notifications } from "@/features/dashboard/notifications";
import { SidebarProvider } from "@/components/ui/sidebar";
import { ServerPicker } from "@/components/server-picker";
import { Setup } from "@/features/dashboard/setup";
import { Summary } from "@/features/dashboard/summary";
import { usePalette } from "@/features/dashboard/use-palette";
import { PanelTheme, usePanelTheme } from "@/features/dashboard/theme";
import { PeriodPicker } from "@/features/dashboard/period-picker";
import { changePeriod, usePeriod } from "@/features/dashboard/use-period";
import { useDashboardNavigation, useCurrentGuild } from "@/features/dashboard/navigation";
import CalendarRange from "@/features/dashboard/calendar-range";
import Palette from "@/features/dashboard/palette";
import { visibleGroups, normalizeSearch, type Section } from "@/features/dashboard/sections";
import { Totals, Ranking, Profile } from "@/features/dashboard/overview";
vi.mock("geist/font/sans", () => ({
  GeistSans: { className: "geist", style: { fontFamily: "Geist" } },
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(location.search),
  usePathname: () => location.pathname,
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
const data = dashboardData(),
  scope = { actorId: data.player.id, guildId: data.server.id };
const guilds = [
  { ...data.server, installed: true },
  { id: "323456789012345678", name: "Second", installed: true },
];
let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider messages={pt} locale="pt-BR" timeZone="UTC">
      <QueryClientProvider client={client}>
        <DashboardStoreProvider>
          <PreferencesProvider>{children}</PreferencesProvider>
        </DashboardStoreProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}
beforeEach(() => {
  client = new QueryClient();
  client.setQueryData(dashboardKey(scope), data);
  window.history.replaceState(null, "", "/pt-BR/dashboard");
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("scrollTo", vi.fn());
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
  client.clear();
  vi.unstubAllGlobals();
});
it("loads separate batches, preserves rank, filters accented names and exports only selected fields after validation", async () => {
  const first = { ...data, rankingSize: 15 };
  client.setQueryData(dashboardKey(scope), first);
  const read = vi
    .spyOn(api, "requestDashboard")
    .mockResolvedValue({ ...data, ranking: [{ ...data.ranking[0]!, name: "Ada", place: 11 }] });
  const download = vi.spyOn(csv, "downloadCsv").mockImplementation(() => {});
  render(<Ranking scope={scope} />, { wrapper });
  fireEvent.click(screen.getByText(pt.fetchNext));
  await screen.findByText("Ada");
  expect(screen.getByText("#11")).toBeDefined();
  expect(read).toHaveBeenCalledWith(
    scope,
    { kind: "read", page: { source: "ranking", index: 1 } },
    expect.any(AbortSignal),
  );
  fireEvent.click(screen.getByText(pt.fetchPrevious));
  fireEvent.click(screen.getByText(pt.unit));
  fireEvent.change(screen.getByLabelText(pt.searchTable), { target: { value: "amelie" } });
  expect(screen.queryByText("Luna")).toBeNull();
  fireEvent.click(screen.getByLabelText(pt.selectRows));
  read.mockResolvedValue(first);
  fireEvent.click(screen.getByText(pt.exportSelected, { exact: false }));
  await waitFor(() =>
    expect(download).toHaveBeenCalledWith(pt.ranking, [
      expect.any(Array),
      ["Amélie", 5, "—", 3350],
    ]),
  );
  expect(client.getQueryData(dashboardKey(scope))).toEqual(first);
});
it("blocks an entire export when authorization fails, and discards private data on revocation", async () => {
  const audit = [{ action: "ban", createdAt: "2026-01-01T00:00:00Z" }];
  client.setQueryData(dashboardKey(scope), { ...data, admin: { ...data.admin, audit } });
  const read = vi
    .spyOn(api, "requestDashboard")
    .mockRejectedValueOnce(new ApiError("network"))
    .mockRejectedValueOnce(new ApiError("denied"));
  const download = vi.spyOn(csv, "downloadCsv").mockImplementation(() => {});
  render(<AuditTable scope={scope} />, { wrapper });
  const exportCSV = screen.getByText(pt.downloadCsv, { exact: false });
  fireEvent.click(exportCSV);
  await waitFor(() => expect(exportCSV.hasAttribute("disabled")).toBe(false));
  expect(read).toHaveBeenCalledOnce();
  expect(download).not.toHaveBeenCalled();
  fireEvent.click(exportCSV);
  await waitFor(() => expect(screen.queryByRole("table")).toBeNull());
  expect(client.getQueryData(dashboardKey(scope))).toBeUndefined();
  expect(download).not.toHaveBeenCalled();
});
it("clears history on demand and isolates recent pages by server", () => {
  const { result, rerender } = renderHook(
    ({ key, id }: { key: Section; id: string }) => usePalette(key, true, id),
    { initialProps: { key: "overview" as Section, id: "A" } },
  );
  rerender({ key: "ranking", id: "A" });
  expect(result.current.recent).toEqual(["overview"]);
  rerender({ key: "overview", id: "B" });
  expect(result.current.recent).toEqual([]);
  rerender({ key: "profile", id: "B" });
  expect(result.current.recent).toEqual(["overview"]);
  act(() => result.current.clearRecent());
  expect(result.current.recent).toEqual([]);
});
it("keeps recent destinations in memory and ignores shortcuts while editing", () => {
  const { result, rerender } = renderHook(
    ({ key, allowed }: { key: Section; allowed: boolean }) =>
      usePalette(key, allowed, scope.guildId),
    { initialProps: { key: "overview" as Section, allowed: true } },
  );
  rerender({ key: "welcome", allowed: true });
  expect(result.current.recent).toEqual(["overview"]);
  const input = document.createElement("input");
  document.body.append(input);
  fireEvent.keyDown(input, { key: "k", ctrlKey: true });
  expect(result.current.search).toBe(false);
  input.remove();
  fireEvent.keyDown(window, { key: "K", metaKey: true });
  expect(result.current.search).toBe(true);
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  expect(result.current.search).toBe(false);
  rerender({ key: "overview", allowed: false });
  expect(result.current.recent).toEqual([]);
});
it("filters a large server list by accent, handles long names and never invites on selection", async () => {
  const choose = vi.fn();
  const name = "Árvore " + "Luna ".repeat(16) + "final";
  const list = Array.from({ length: 48 }, (_, i) => ({
    id: String(1000 + i),
    installed: i !== 30,
    name: i === 30 ? name : "Server " + i,
  }));
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const { rerender } = render(
    <SidebarProvider>
      <ServerPicker guilds={list} id="1000" choose={choose} />
    </SidebarProvider>,
    {
      wrapper,
    },
  );
  fireEvent.click(screen.getByRole("combobox", { name: pt.server + " · Server 0" }));
  const search = await screen.findByPlaceholderText(pt.searchServers);
  fireEvent.change(search, { target: { value: "arvore" } });
  await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
  fireEvent.keyDown(search, { key: "ArrowDown" });
  fireEvent.keyDown(search, { key: "Enter" });
  await waitFor(() => expect(choose).toHaveBeenCalledWith("1030"));
  rerender(
    <SidebarProvider>
      <ServerPicker guilds={[]} id="" choose={choose} />
    </SidebarProvider>,
  );
  fireEvent.click(screen.getByLabelText(pt.server));
  expect(await screen.findByText(pt.empty)).toBeDefined();
  expect(choose).toHaveBeenCalledOnce();
});
it("uses the selected guild and canonical section and handles navigation", () => {
  const { result, rerender } = renderHook(
    () => useDashboardNavigation(useCurrentGuild(guilds), scope.actorId),
    {
      wrapper,
    },
  );
  expect(location.pathname).toBe("/pt-BR/dashboard/" + scope.guildId + "/overview");
  expect(document.cookie).toContain("fernn_server=" + scope.guildId);
  act(() => result.current.select("ranking"));
  rerender();
  expect(result.current.section).toBe("ranking");
  act(() => result.current.choose(guilds[1]!.id));
  rerender();
  expect(result.current.id).toBe(guilds[1]!.id);
  expect(result.current.section).toBe("overview");
});
it("isolates the panel theme and restores the site including portal styles", () => {
  function Toggle() {
    const { night, toggle } = usePanelTheme();
    return <button onClick={toggle}>{String(night)}</button>;
  }
  document.documentElement.classList.add("dark");
  const { unmount } = render(
    <PanelTheme initial={false}>
      <Toggle />
    </PanelTheme>,
    { wrapper },
  );
  expect(document.body.style.fontFamily).toBe("Geist");
  expect(document.documentElement.classList.contains("dark")).toBe(false);
  fireEvent.click(screen.getByText("false"));
  expect(screen.getByText("true")).toBeDefined();
  expect(document.cookie).toContain("fernn_theme=dark");
  unmount();
  expect(document.body.style.fontFamily).toBe("");
  expect(document.documentElement.classList.contains("dark")).toBe(true);
});
it("filters the same routes by permissions, accents and keywords", async () => {
  expect(visibleGroups(false).flatMap((g) => g.items)).toHaveLength(5);
  expect(normalizeSearch("  RECEPÇÃO ")).toEqual("recepcao");
  const props = {
    guilds,
    available: true,
    choose: vi.fn(),
    select: vi.fn(),
    close: vi.fn(),
    recent: ["ranking" as Section],
    clearRecent: vi.fn(),
    refresh: vi.fn(),
  };
  const { rerender } = render(<Palette {...props} admin={false} />, { wrapper });
  expect(screen.queryByRole("option", { name: pt.welcome })).toBeNull();
  expect(screen.getAllByRole("option", { name: pt.ranking })).toHaveLength(1);
  fireEvent.click(screen.getByRole("option", { name: pt.clearRecentPages }));
  expect(props.clearRecent).toHaveBeenCalledOnce();
  const input = screen.getByRole("combobox");
  fireEvent.keyDown(input, { altKey: true, code: "Digit3" });
  expect(props.select).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { altKey: true, code: "Digit2" });
  expect(props.select).toHaveBeenCalledWith("ranking");
  expect(props.close).toHaveBeenCalledOnce();
  props.close.mockClear();
  props.select.mockClear();
  rerender(<Palette {...props} admin />);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "welcome" } });
  const welcome = await screen.findByRole("option", { name: pt.welcome });
  fireEvent.keyDown(input, { altKey: true, code: "Digit2" });
  expect(props.select).not.toHaveBeenCalled();
  fireEvent.click(welcome);
  expect(props.select).toHaveBeenCalledWith("welcome");
  expect(props.close).toHaveBeenCalledOnce();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "Second" } });
  fireEvent.click(await screen.findByRole("option", { name: "Second" }));
  expect(props.choose).toHaveBeenCalledWith(guilds[1]!.id);
});
it("opens only authorized notices without implicit reads and keeps an unsuccessful write visible", async () => {
  const mail = {
    more: false,
    unread: 1,
    items: [
      {
        id: crypto.randomUUID(),
        section: "raid" as const,
        code: "raidAlert" as const,
        read: false,
        resolved: false,
        createdAt: new Date().toISOString(),
      },
    ],
  };
  const select = vi.fn();
  const request = vi.spyOn(api, "requestDashboard").mockRejectedValueOnce(new ApiError("invalid"));
  render(<Notifications scope={scope} server="Test" select={select} mail={mail} />, { wrapper });
  fireEvent.click(screen.getByLabelText(pt.noticeCenter, { exact: false }));
  expect(await screen.findByText(pt.raidAlert)).toBeDefined();
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(pt.noticeAll));
  expect(await screen.findByText(pt.noticeFailure)).toBeDefined();
  expect(request).toHaveBeenCalledWith(scope, { kind: "notice", id: mail.items[0]!.id, all: true });
  fireEvent.click(screen.getByText(pt.raidAlert));
  expect(select).toHaveBeenCalledWith("raid");
});
it("scopes setup dismissal by server and distinguishes stale diagnostics, permissions and fixes", () => {
  const select = vi.fn(),
    refresh = vi.fn(),
    admin = data.admin!;
  const info = {
    checkedAt: new Date().toISOString(),
    language: "pt-BR" as const,
    status: "attention" as const,
    ping: 31,
    issues: [{ section: "raid" as const, code: "logAccess" as const }],
  };
  const view = (guild: string, checkedAt = info.checkedAt) => (
    <Setup
      guild={guild}
      select={select}
      refresh={refresh}
      admin={{ ...admin, diagnostics: { ...info, checkedAt } }}
    />
  );
  const { rerender } = render(view("a"), { wrapper });
  expect(screen.getByText(pt.checkWarn)).toBeDefined();
  fireEvent.click(screen.getByText(pt.logAccess, { exact: false }));
  expect(select).toHaveBeenCalledWith("logs");
  fireEvent.click(screen.getByText(pt.checkAgain));
  expect(refresh).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByLabelText(pt.hideGuide));
  expect(screen.queryByText(pt.setupGuide)).toBeNull();
  rerender(view("b", new Date(Date.now() - 150000).toISOString()));
  expect(screen.getByText(pt.setupGuide)).toBeDefined();
  expect(screen.getByText(pt.checkUnknown)).toBeDefined();
  expect(screen.queryByText(pt.logAccess, { exact: false })).toBeNull();
  rerender(
    <Setup
      guild="b"
      select={select}
      refresh={refresh}
      admin={{ ...admin, diagnostics: { ...info, status: "healthy", issues: [] } }}
    />,
  );
  const health = screen.getByRole("button", { name: new RegExp(pt.checkGood) });
  expect(health.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(health);
  expect(health.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByText(/Discord Gateway/)).toBeDefined();
  fireEvent.click(screen.getByText(pt.checkAgain));
  expect(refresh).toHaveBeenCalledTimes(2);
  rerender(view("a"));
  expect(screen.queryByText(pt.setupGuide)).toBeNull();
});
it("renders server and personal summaries without mixing data", async () => {
  const select = vi.fn();
  const { rerender } = render(
    <>
      <Totals scope={scope} stats={false} />
      <Summary scope={scope} select={select} />
    </>,
    { wrapper },
  );
  expect(screen.getByText(pt.messages)).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: pt.audit }));
  expect(select).toHaveBeenCalledWith("audit");
  const member = dashboardData();
  delete member.admin;
  act(() => {
    client.setQueryData(dashboardKey(scope), member);
  });
  await waitFor(() => expect(screen.queryByText(pt.messages)).toBeNull());
  expect(screen.getByText(pt.totalXp)).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: pt.toProfile }));
  expect(select).toHaveBeenCalledWith("profile");
  rerender(<Profile scope={scope} />);
  expect(screen.getByText(data.player.name)).toBeDefined();
  rerender(<Ranking scope={scope} />);
  expect(screen.getByRole("table")).toBeDefined();
});
it("changes the period on the URL and handles an empty export", async () => {
  const { rerender } = render(<PeriodPicker scope={scope} values={[]} server />, { wrapper });
  expect(screen.getByRole("button", { name: pt.downloadCsv }).hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: /Período de dados/ }));
  fireEvent.click(await screen.findByText(pt.week));
  expect(location.search).toBe("?range=7d");
  changePeriod("90d");
  expect(
    renderHook(usePeriod).result.current.end - renderHook(usePeriod).result.current.start,
  ).toBe(90);
  rerender(<PeriodPicker scope={scope} values={data.history} server={false} />);
  expect(screen.getByRole("button", { name: pt.downloadCsv }).hasAttribute("disabled")).toBe(false);
  const download = vi.spyOn(csv, "downloadCsv").mockImplementation(() => {});
  const read = vi.spyOn(api, "requestDashboard").mockResolvedValue(data);
  fireEvent.click(screen.getByRole("button", { name: pt.downloadCsv }));
  await waitFor(() => expect(download).toHaveBeenCalledOnce());
  expect(read).toHaveBeenCalledWith(scope, { kind: "read" }, expect.any(AbortSignal));
});
it("applies one UTC calendar day", () => {
  const apply = vi.fn();
  render(<CalendarRange apply={apply} />, { wrapper });
  const button = screen.getByRole("button", { name: pt.applyPeriod });
  expect(button.hasAttribute("disabled")).toBe(true);
  fireEvent.click(document.querySelector("[data-today=true] button")!);
  fireEvent.click(button);
  expect(apply).toHaveBeenCalledOnce();
});
