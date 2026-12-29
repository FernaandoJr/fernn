"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createStore, useStore } from "zustand";
import { persist, createJSONStorage, type StateStorage } from "zustand/middleware";

const storage: StateStorage = {
  getItem(name) {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem(name, value) {
    try {
      localStorage.setItem(name, value);
    } catch {
      /* Preferences remain usable in memory. */
    }
  },
  removeItem(name) {
    try {
      localStorage.removeItem(name);
    } catch {
      /* Browser storage disabled. */
    }
  },
};
type Preferences = { compact: boolean; setCompact: (compact: boolean) => void };
function read(data: unknown) {
  return {
    compact: !!(data && typeof data === "object" && "compact" in data && data.compact === true),
  };
}
export function createPreferences(target: StateStorage = storage) {
  return createStore<Preferences>()(
    persist(
      (set) => ({
        compact: false,
        setCompact: (compact) => set({ compact }),
      }),
      {
        name: "fernn.dashboard.preferences",
        version: 1,
        storage: createJSONStorage(() => target),
        skipHydration: true,
        partialize: (state) => ({ compact: state.compact }),
        migrate: read,
        merge: (data, current) => ({ ...current, ...read(data) }),
      },
    ),
  );
}
type Store = ReturnType<typeof createPreferences>;
const Context = createContext<Store | null>(null);
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createPreferences());
  useEffect(() => {
    void store.persist.rehydrate();
  }, [store]);
  return <Context.Provider value={store}>{children}</Context.Provider>;
}
export function useTablePreferences() {
  const store = useContext(Context);
  if (!store) throw new Error("Missing preferences provider");
  return useStore(store);
}
