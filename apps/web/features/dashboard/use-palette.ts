import { useEffect, useState } from "react";
import type { Section } from "./sections";
export function usePalette(section: Section, available: boolean) {
  const [search, setSearch] = useState(false);
  const [recent, setRecent] = useState<Section[]>([]);
  useEffect(() => {
    if (available) setRecent((list) => [section, ...list.filter((k) => k !== section)].slice(0, 4));
    else setRecent([]);
  }, [section, available]);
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
      setSearch((v) => !v);
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [search]);
  return { recent: recent.filter((k) => k !== section), search, setSearch };
}
