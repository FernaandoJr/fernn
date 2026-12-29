"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { createStore, useStore } from "zustand";
import type { Settings } from "@fernn/contract";

export type DraftKey = keyof Settings;
export type Draft = {
  base: Settings[DraftKey];
  changes: Record<string, unknown>;
  post: string;
};
type State = {
  hidden: Record<string, boolean>;
  showGuide: (guild: string, visible: boolean) => void;
  drafts: Readonly<Record<string, Readonly<Partial<Record<DraftKey, Draft>>>>>;
  mark: (guild: string, key: DraftKey, draft: Draft | undefined) => void;
  drop: (guild?: string) => void;
  dropAdmin: (guild: string) => void;
};
export function createDashboardStore() {
  return createStore<State>((set) => ({
    drafts: {},
    hidden: {},
    showGuide: (guild, visible) =>
      set((state) => ({ hidden: { ...state.hidden, [guild]: !visible } })),
    mark: (guild, key, draft) =>
      set((state) => {
        if (state.drafts[guild]?.[key] === draft) return state;
        const drafts = { ...state.drafts };
        const group = { ...drafts[guild] };
        if (draft) group[key] = draft;
        else delete group[key];
        if (Object.keys(group).length) drafts[guild] = group;
        else delete drafts[guild];
        return { drafts };
      }),
    dropAdmin: (guild) =>
      set((state) => {
        const group = state.drafts[guild];
        if (!group) return state;
        const drafts = { ...state.drafts };
        const personal = { card: group.card, language: group.language };
        if (!personal.card && !personal.language) delete drafts[guild];
        else drafts[guild] = personal;
        return { drafts };
      }),
    drop: (guild) =>
      set((state) => {
        if (!guild) return { drafts: {} };
        const drafts = { ...state.drafts };
        delete drafts[guild];
        return { drafts };
      }),
  }));
}
type Store = ReturnType<typeof createDashboardStore>;
const Context = createContext<Store | null>(null);
export function DashboardStoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createDashboardStore);
  return <Context.Provider value={store}>{children}</Context.Provider>;
}
export function useDashboardStore() {
  const store = useContext(Context);
  if (!store) throw Error("Missing DashboardStoreProvider");
  return store;
}
export function useHasUnsavedChanges() {
  return useStore(useDashboardStore(), (s) => Object.keys(s.drafts).length > 0);
}
export function useDiscardDraft(guild: string, key: DraftKey) {
  const store = useDashboardStore();
  return (expected: Draft | undefined) => {
    const state = store.getState();
    if (state.drafts[guild]?.[key] !== expected) return false;
    state.mark(guild, key, undefined);
    return true;
  };
}
export function useSectionDraft(guild: string, key: DraftKey) {
  return useStore(useDashboardStore(), (s) => s.drafts[guild]?.[key]);
}
