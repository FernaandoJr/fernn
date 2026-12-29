"use client";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { invite } from "@/lib/invite";
import { normalizeSearch } from "@/features/dashboard/sections";
import { Avatar, AvatarImage, AvatarFallback } from "./ui/avatar";
import { Button } from "./ui/button";
import { Popover, PopoverTrigger, PopoverContent } from "./ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "./ui/command";

export type Server = { name: string; id: string; installed: boolean; icon?: string | null };
function Picture({ server, small = false }: { server: Server; small?: boolean }) {
  return (
    <Avatar aria-hidden className={small ? "size-4 text-[9px]" : "size-6 text-xs"}>
      <AvatarImage src={server.icon ?? undefined} alt="" />
      <AvatarFallback className="bg-primary text-primary-foreground">
        {server.name.trim().slice(0, 2).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}
export function ServerPicker({
  guilds,
  id,
  choose,
}: {
  guilds: Server[];
  id: string;
  choose: (id: string) => void;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const current = guilds.find((g) => g.id === id);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          role="combobox"
          aria-expanded={open}
          aria-label={t("server")}
          title={current?.name}
          variant="ghost"
          size="sm"
          className="min-w-0 max-w-60 gap-1 px-2 text-[13px] h-7"
        >
          {current && <Picture server={current} small />}
          <span className="truncate max-sm:sr-only">{current?.name ?? t("server")}</span>
          <ChevronsUpDown className="size-3.5! text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-64 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border-border p-0"
      >
        <Command
          className="rounded-none"
          tabIndex={guilds.length > 6 ? -1 : 0}
          label={t("servers")}
          filter={(value, query) =>
            normalizeSearch(value).includes(normalizeSearch(query)) ? 1 : 0
          }
        >
          {guilds.length > 6 && (
            <CommandInput aria-label={t("searchServers")} placeholder={t("searchServers")} />
          )}
          <CommandList className="max-h-[min(21rem,60svh)]">
            <CommandEmpty>{t("empty")}</CommandEmpty>
            {[true, false].map((installed) => {
              const rows = guilds.filter((g) => g.installed === installed);
              return (
                rows.length > 0 && (
                  <CommandGroup
                    key={String(installed)}
                    heading={t(installed ? "servers" : "eligible")}
                  >
                    {rows.map((g) => (
                      <CommandItem
                        key={g.id}
                        value={g.name + " " + g.id}
                        aria-label={g.name}
                        aria-current={g.id === id}
                        onSelect={() => {
                          setOpen(false);
                          choose(g.id);
                        }}
                        className="gap-3 py-2"
                      >
                        <Picture server={g} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{g.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {t(g.installed ? "connectedServer" : "addServer")}
                          </span>
                        </span>
                        {g.id === id && <Check />}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )
              );
            })}
          </CommandList>
          <CommandSeparator alwaysRender />
          <Button asChild variant="ghost" className="m-1 justify-start font-normal">
            <a href={invite}>
              <Plus />
              {t("addServer")}
            </a>
          </Button>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
