// @vitest-environment jsdom
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import {
  act,
  renderHook,
  cleanup,
  render,
  fireEvent,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useState, type ReactNode } from "react";
import { useSettingsForm } from "@/features/settings/use-settings-form";
import {
  createDashboardStore,
  DashboardStoreProvider,
  useHasUnsavedChanges,
} from "@/stores/dashboard";
import { dashboardPath, resolveLocation } from "@/features/dashboard/navigation";
import { groups, canShow, isSection } from "@/features/dashboard/sections";
import { QueryProvider } from "@/components/providers/query-provider";
import { DataTable } from "@/components/data-table";
import { SectionCards } from "@/components/section-cards";
import { PreferencesProvider } from "@/stores/preferences";
import { History } from "@/features/moderation/history";
import { mergeCases } from "@/features/moderation/operations";
import { Editor } from "@/components/editor";
import { dashboardData } from "../fixtures/dashboard";
import pt from "@/messages/pt-BR/common.json";
const data = dashboardData();
const first = data.admin!.settings.welcome;
const second = { ...first, revision: 2, text: "Remote" };
afterEach(cleanup);
function wrapper({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider messages={pt} locale="pt-BR" timeZone="UTC">
      <QueryProvider>
        <DashboardStoreProvider>{children}</DashboardStoreProvider>
      </QueryProvider>
    </NextIntlClientProvider>
  );
}
describe("scope", () => {
  it("has 18 unique routes and five member sections", () => {
    const sections = groups.flatMap((s) => s.items);
    expect(new Set(sections).size).toBe(18);
    expect(sections.filter((s) => canShow(s, false))).toHaveLength(5);
    const servers = [{ ...data.server, installed: true }];
    for (const section of sections) {
      expect(isSection(section)).toBe(true);
      expect(resolveLocation(dashboardPath("pt-BR", data.server.id, section), servers)).toEqual({
        id: data.server.id,
        section,
        valid: true,
      });
    }
    expect(resolveLocation("/pt-BR/dashboard", servers).section).toBe("overview");
    for (const suffix of [
      "a/overview",
      data.server.id + "/constructor",
      data.server.id + "/logs/more",
    ]) {
      expect(resolveLocation("/pt-BR/dashboard/" + suffix, servers).valid).toBe(false);
    }
  });
  it("isolates requests, servers, administrative and personal data", () => {
    const a = createDashboardStore(),
      b = createDashboardStore();
    const draft = { base: first, changes: { text: "local" }, post: "newPost" };
    const { mark, drop, dropAdmin } = a.getState();
    mark("a", "welcome", draft);
    mark("b", "welcome", draft);
    mark("a", "card", { ...draft, base: data.personal.card });
    expect(b.getState().drafts).toEqual({});
    dropAdmin("a");
    expect(a.getState().drafts.a?.welcome).toBeUndefined();
    expect(a.getState().drafts.a?.card).toBeDefined();
    expect(a.getState().drafts.b?.welcome).toBe(draft);
    drop("b");
    expect(a.getState().drafts.b).toBeUndefined();
    drop();
    expect(a.getState().drafts).toEqual({});
  });
});
describe("domain controls", () => {
  beforeEach(() =>
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    ),
  );
  afterEach(() => vi.unstubAllGlobals());
  it("keeps ranking ties, density, long names and the last available page after a refresh", async () => {
    const longName = "Ranking ".repeat(25) + "end";
    const ranking = Array.from({ length: 11 }, (_, index) => ({
      id: String(index),
      name: index === 10 ? longName : "Number " + index,
      total: 42,
      place: 1,
    }));
    function table(rows: typeof ranking) {
      return (
        <PreferencesProvider>
          <DataTable data={rows} />
        </PreferencesProvider>
      );
    }
    const { rerender } = render(table(ranking), { wrapper });
    expect(screen.getAllByText("#1")).toHaveLength(10);
    const compact = screen.getByRole("switch");
    fireEvent.click(compact);
    expect(compact.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: pt.nextPage }));
    expect(screen.getByTitle(longName)).toBeDefined();
    expect(screen.getByText("2 / 2")).toBeDefined();
    rerender(table(ranking.slice(0, 2)));
    expect(screen.getByText("Number 1")).toBeDefined();
    rerender(table([]));
    expect(screen.getByText(pt.empty)).toBeDefined();
  });
  it("keeps activity totals separate from XP on first access and after refresh", () => {
    const { rerender } = render(<SectionCards data={data} />, { wrapper });
    expect(screen.getByText(pt.totalXp)).toBeDefined();
    expect(screen.getByText(pt.members)).toBeDefined();
    expect(screen.getByText(data.player.total.toLocaleString("pt-BR"))).toBeDefined();
    rerender(<SectionCards data={data} activity={[]} />);
    expect(screen.getAllByText("—")).toHaveLength(4);
    rerender(
      <SectionCards
        data={data}
        activity={[
          {
            day: Math.floor(Date.now() / 86400000),
            messages: 0,
            voiceEntries: 0,
            joins: 0,
            leaves: 0,
          },
        ]}
      />,
    );
    expect(screen.getAllByText("0")).toHaveLength(4);
    expect(screen.queryByText(pt.totalXp)).toBeNull();
    const activity = data.admin!.activity;
    rerender(<SectionCards data={data} activity={activity} />);
    for (const key of ["messages", "joins", "leaves", "voiceEntries"] as const) {
      expect(screen.getByText(pt[key])).toBeDefined();
      const total = activity.reduce((sum, entry) => sum + entry[key], 0);
      expect(screen.getAllByText(total.toLocaleString("pt-BR")).length).toBeGreaterThan(0);
    }
  });
  it("shows actor, target and date in audit rows", () => {
    const entry = {
      ...data.admin!.audit[0]!,
      actorId: data.player.id,
      targetId: data.ranking[0]!.id,
    };
    render(
      <PreferencesProvider>
        <History rows={[entry]} />
      </PreferencesProvider>,
      { wrapper },
    );
    expect(screen.getByText(pt.actor + " · " + entry.actorId)).toBeDefined();
    expect(screen.getByText(pt.subject + " · " + entry.targetId)).toBeDefined();
    expect(screen.getByText(new Date(entry.createdAt).toLocaleString("pt-BR"))).toBeDefined();
  });
  it.each(["timeout", "untimeout", "warn"])(
    "matches only a confirmed %s operation with the same ID",
    (action) => {
      const pending = {
        ...data.admin!.cases[0]!,
        operationId: crypto.randomUUID(),
        action,
        status: "pending" as const,
      };
      const confirmed = { ...pending, status: "done" as const };
      const separate = { ...pending, operationId: crypto.randomUUID() };
      expect(mergeCases([confirmed], [pending, separate], confirmed)).toEqual([
        separate,
        confirmed,
      ]);
    },
  );
  const settings = { ...data.personal, ...data.admin!.settings };
  it.each(Object.values(settings).map((row) => [row.kind, row] as const))(
    "mounts %s without a spurious save",
    (_, initial) => {
      const save = vi.fn();
      render(<Editor initial={initial} save={save} data={data} />, { wrapper });
      expect(screen.queryByText(pt.unsaved)).toBeNull();
      expect(save).not.toHaveBeenCalled();
    },
  );
  it("checks the level range, explains a field error and accepts a valid value", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, data });
    render(<Editor initial={settings.levels} save={save} data={data} />, { wrapper });
    const voice = screen.getByLabelText(pt.voiceXp);
    fireEvent.change(voice, { target: { value: "31" } });
    fireEvent.click(screen.getByText(pt.save));
    const error = await screen.findByRole("alert");
    expect(error.textContent).toContain("30");
    await waitFor(() => expect(document.activeElement).toBe(voice));
    expect(voice.getAttribute("aria-describedby")).toBe(error.id);
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(voice, { target: { value: "4" } });
    fireEvent.click(screen.getByText(pt.save));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ ...settings.levels, voice: 4 }));
  });
  it("keeps humans, bots and selectable roles independent", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, data });
    render(<Editor initial={settings.roles} save={save} data={data} />, { wrapper });
    const roles = data.admin!.roles;
    const controls = screen.getAllByRole("checkbox");
    for (const i of [0, 4, 8]) fireEvent.click(controls[i]!);
    fireEvent.click(screen.getByText(pt.save));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        ...settings.roles,
        humans: [roles[0]!.id],
        bots: [roles[1]!.id],
        selectable: [roles[2]!.id],
      }),
    );
  });
  it("keeps a rejected reaction editable", async () => {
    const save = vi.fn();
    render(<Editor initial={settings.reaction} save={save} data={data} />, { wrapper });
    fireEvent.change(screen.getByLabelText(pt.title), { target: { value: "New" } });
    fireEvent.click(screen.getByText(pt.newReaction));
    expect(await screen.findByText(pt.invalid)).toBeDefined();
    expect(save).not.toHaveBeenCalled();
  });
  it("drops local URLs when leaving a greeting with an unsaved GIF", async () => {
    const revoked = vi.fn();
    vi.stubGlobal(
      "URL",
      class extends URL {
        static override createObjectURL = vi.fn(() => "blob:local");
        static override revokeObjectURL = revoked;
      },
    );
    try {
      const save = vi.fn();
      const { unmount } = render(<Editor initial={first} save={save} data={data} />, { wrapper });
      const file = new File([new Uint8Array(1200)], "test.gif", { type: "image/gif" });
      fireEvent.change(screen.getByLabelText(pt.image), { target: { files: [file] } });
      expect(await screen.findByRole("img")).toBeDefined();
      unmount();
      expect(revoked).toHaveBeenCalledWith("blob:local");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
describe("settings", () => {
  it("preserves dirty fields on a newer snapshot until review", () => {
    const { result, rerender } = renderHook(
      (initial: typeof first) => useSettingsForm("a", initial),
      { initialProps: first, wrapper },
    );
    act(() => result.current.edit("text", "Local"));
    expect(result.current.dirty).toBe(true);
    rerender(second);
    expect(result.current.conflict).toBe(true);
    expect(result.current.form.text).toBe("Local");
    expect(result.current.form.revision).toBe(1);
    act(() => result.current.reapply());
    expect(result.current.form.revision).toBe(2);
    expect(result.current.form.text).toBe("Local");
    act(() => result.current.discard());
    expect(result.current.form).toEqual(second);
    expect(result.current.dirty).toBe(false);
  });
  it("merges untouched fields while holding the base revision for explicit review", () => {
    const { result, rerender } = renderHook(
      (initial: typeof first) => useSettingsForm("a", initial),
      { initialProps: first, wrapper },
    );
    act(() => result.current.edit("text", "Draft"));
    rerender({ ...second, channel: null });
    expect(result.current.form).toMatchObject({ text: "Draft", channel: null, revision: 1 });
    expect(result.current.changes).toEqual({ text: "Draft" });
    act(() => result.current.reapply());
    expect(result.current.form).toMatchObject({ text: "Draft", channel: null, revision: 2 });
  });
  it("guards a file-only change on a remote update", () => {
    const { result, rerender } = renderHook(
      (initial: typeof first) => useSettingsForm("a", initial, true),
      { initialProps: first, wrapper },
    );
    rerender(second);
    expect(result.current.conflict).toBe(true);
    expect(result.current.form.revision).toBe(1);
  });
  it("syncs clean forms and detects returning to the original value", () => {
    const { result, rerender } = renderHook(
      (initial: typeof first) => useSettingsForm("a", initial),
      { initialProps: first, wrapper },
    );
    rerender(second);
    expect(result.current.form.text).toBe("Remote");
    act(() => result.current.edit("text", "Change"));
    act(() => result.current.edit("text", "Remote"));
    expect(result.current.dirty).toBe(false);
  });
  it("restores a draft when returning and discards only that guild", () => {
    function Form({ guild }: { guild: string }) {
      const { form, edit, discard } = useSettingsForm(guild, first);
      return (
        <>
          <button onClick={() => edit("text", guild)}>Edit</button>
          <button onClick={() => discard()}>Reset</button>
          <p>{String(form.text)}</p>
        </>
      );
    }
    function Host() {
      const [guild, set] = useState("a");
      const dirty = useHasUnsavedChanges();
      return (
        <>
          <button onClick={() => set(guild === "a" ? "b" : "a")}>Switch</button>
          {dirty && <div>Dirty</div>}
          <Form key={guild} guild={guild} />
        </>
      );
    }
    render(<Host />, { wrapper });
    const press = (s: string) => fireEvent.click(screen.getByText(s));
    press("Edit");
    press("Switch");
    expect(screen.getByText(first.text)).toBeDefined();
    press("Edit");
    press("Switch");
    expect(screen.getByText("a")).toBeDefined();
    press("Reset");
    expect(screen.getByText("Dirty")).toBeDefined();
    press("Switch");
    expect(screen.getByText("b")).toBeDefined();
    press("Reset");
    expect(screen.queryByText("Dirty")).toBeNull();
  });
  it("saves once and resets the action bar on acknowledgement", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, data });
    render(<Editor initial={first} save={save} data={data} />, { wrapper });
    const text = screen.getByRole("textbox");
    fireEvent.change(text, { target: { value: "Olá, {user}!" } });
    const submit = screen.getByText(pt.save);
    fireEvent.click(submit);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith({ ...first, text: "Olá, {user}!" });
    expect(await screen.findByText(pt.saved)).toBeDefined();
    expect(screen.queryByText(pt.unsaved)).toBeNull();
  });
});
