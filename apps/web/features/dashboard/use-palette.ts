import { useEffect, useState, useCallback, useRef } from "react";
import type { Section } from "./sections";
export function usePalette(section: Section, available: boolean, guildId: string) {
  const [search, display] = useState(false);
  const origin = useRef<HTMLElement | null>(null);
  const setSearch = useCallback((open: boolean) => {
    if (open)
      origin.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    else {
      const path = location.href;
      const trigger = origin.current;
      requestAnimationFrame(() => {
        if (path !== location.href || document.querySelector('[role="dialog"]')) return;
        if (trigger?.isConnected && trigger !== document.body)
          trigger.focus({ preventScroll: true });
        else
          document
            .querySelector<HTMLElement>('header [data-sidebar="trigger"]')
            ?.focus({ preventScroll: true });
      });
    }
    display(open);
  }, []);
  const [history, setHistory] = useState<{ guild: string; items: Section[] }>({
    guild: guildId,
    items: [],
  });
  const recent = history.guild === guildId && available ? history.items : [];
  function clearRecent() {
    setHistory({ guild: guildId, items: [] });
  }
  useEffect(() => {
    setHistory((previous) => ({
      guild: guildId,
      items: available
        ? [
            section,
            ...(previous.guild === guildId ? previous.items : []).filter((k) => k !== section),
          ].slice(0, 6)
        : [],
    }));
  }, [section, available, guildId]);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        (!e.ctrlKey && !e.metaKey) ||
        e.key.toLowerCase() !== "k"
      )
        return;
      if (
        !search &&
        (document.querySelector("[role=dialog]") ||
          (e.target instanceof HTMLElement &&
            e.target.closest("input,textarea,[contenteditable=true]")))
      )
        return;
      e.preventDefault();
      setSearch(!search);
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [search, setSearch]);
  return { clearRecent, recent: recent.filter((k) => k !== section), search, setSearch };
}
