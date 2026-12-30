import type { KeyboardEvent } from "react";
import type { IconComponent } from "@icons-d2/react/create-icon";
import { CommandItem, CommandShortcut } from "@/components/ui/command";

// Only mounted options can run, including after filtering or permission changes.
export function runShortcut(event: KeyboardEvent<HTMLInputElement>) {
  if (
    !event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.repeat ||
    event.nativeEvent.isComposing
  )
    return;
  if (!/^Digit[1-9]$/.test(event.code)) return;
  const shortcut = "Alt+" + event.code.slice(-1);
  const option = event.currentTarget
    .closest("[cmdk-root]")
    ?.querySelector<HTMLElement>(`[cmdk-item][aria-keyshortcuts="${shortcut}"]`);
  if (!option || option.closest("[hidden]")) return;
  event.preventDefault();
  option.click();
}

export function Result({
  id,
  icon: Icon,
  title,
  aliases = [],
  shortcut,
  run,
}: {
  id: string;
  icon: IconComponent;
  title: string;
  aliases?: string[];
  shortcut?: number | undefined;
  run: () => void;
}) {
  const keys = shortcut ? "Alt+" + shortcut : undefined;
  return (
    <CommandItem value={id} keywords={[title, ...aliases]} onSelect={run} aria-keyshortcuts={keys}>
      <Icon aria-hidden />
      <span className="truncate">{title}</span>
      {keys && (
        <CommandShortcut aria-hidden className="shrink-0 text-foreground/70">
          {keys}
        </CommandShortcut>
      )}
    </CommandItem>
  );
}
