"use client";
import { AddLineDuotone } from "@icons-d2/react/icons/add-line-duotone";
import { CheckLineDuotone } from "@icons-d2/react/icons/check-line-duotone";
import { ChevronsUpDownLineDuotone } from "@icons-d2/react/icons/chevrons-up-down-line-duotone";
import { ServerLineDuotone } from "@icons-d2/react/icons/server-line-duotone";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { invite } from "@/lib/invite";
import { normalizeSearch } from "@/features/dashboard/sections";
import { Avatar, AvatarImage, AvatarFallback, avatarSquircle } from "./ui/avatar";
import { Button } from "./ui/button";
import { SidebarMenuButton, sidebarLabel, useSidebar } from "./ui/sidebar";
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
function Picture({ server, size = "default" }: { server: Server; size?: "default" | "sm" }) {
  return (
    <Avatar aria-hidden size={size} className={avatarSquircle}>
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
  const { state, isMobile, setOpenMobile } = useSidebar();
  const compact = !isMobile && state === "collapsed";
  const [open, setOpen] = useState(false);
  const current = guilds.find((g) => g.id === id);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SidebarMenuButton
          role="combobox"
          aria-expanded={open}
          aria-label={current ? t("server") + " · " + current.name : t("server")}
          title={current?.name}
          className="h-10 gap-2 rounded-[12px] py-1 pl-1 text-base [corner-shape:squircle] supports-[corner-shape:squircle]:rounded-[20px] data-[state=open]:bg-sidebar-accent group-data-[collapsible=icon]:p-0!"
        >
          {current ? <Picture server={current} /> : <ServerLineDuotone className="size-8!" />}
          <span className={`flex min-w-0 flex-1 items-center gap-2 ${sidebarLabel}`}>
            <span className="truncate font-semibold">{current?.name ?? t("server")}</span>
            <ChevronsUpDownLineDuotone
              aria-hidden
              className="ml-auto size-4.5 shrink-0 text-muted-foreground"
            />
          </span>
        </SidebarMenuButton>
      </PopoverTrigger>
      <PopoverContent
        side={compact ? "right" : "bottom"}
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
                          if (isMobile) setOpenMobile(false);
                          choose(g.id);
                        }}
                        className="gap-3 py-2"
                      >
                        <Picture server={g} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{g.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {t(g.installed ? "connectedServer" : "addServer")}
                          </span>
                        </span>
                        {g.id === id && <CheckLineDuotone />}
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
              <AddLineDuotone />
              {t("addServer")}
            </a>
          </Button>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
