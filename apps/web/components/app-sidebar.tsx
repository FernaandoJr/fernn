"use client";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { BookOpen, Terminal, Search } from "lucide-react";
import { ServerPicker, type Server } from "./server-picker";
import { NavMain } from "./nav-main";
import { NavSecondary } from "./nav-secondary";

import { visibleGroups, type Section } from "@/features/dashboard/sections";
import { ScrollArea } from "./ui/scroll-area";
import { Kbd } from "./ui/kbd";
import { Button } from "./ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  sidebarLabel,
  sidebarMotion,
  useSidebar,
} from "./ui/sidebar";

export function AppSidebar({
  guildId,
  guilds,
  choose,
  section,
  admin,
  available,
  onSelect,
  onSearch,
}: {
  guildId: string;
  guilds: Server[];
  choose: (id: string) => void;
  section: Section;
  admin: boolean;
  available: boolean;
  onSelect: (section: Section) => void;
  onSearch: () => void;
}) {
  const t = useTranslations(),
    locale = useLocale(),
    { isMobile, state, setOpenMobile } = useSidebar();
  const [shortcut, setShortcut] = useState("Ctrl K");
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setShortcut("⌘ K");
  }, []);
  const rail = !isMobile && state === "collapsed";
  const visible = available ? visibleGroups(admin) : [];
  const links = [
    { title: t("commands"), icon: Terminal, url: "/" + locale + "/commands" },
    { title: t("guides"), icon: BookOpen, url: "/" + locale + "/guides" },
  ];
  return (
    <Sidebar variant="inset" mobileTitle={t("menu")} closeLabel={t("close")} collapsible="icon">
      <SidebarHeader className="gap-2 pb-2">
        {!isMobile && (
          <SidebarMenu>
            <SidebarMenuItem>
              <ServerPicker guilds={guilds} id={guildId} choose={choose} />
            </SidebarMenuItem>
          </SidebarMenu>
        )}
        <Button
          onClick={() => {
            setOpenMobile(false);
            onSearch();
          }}
          aria-label={rail ? t("findAll") : undefined}
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+k Meta+k"
          variant="outline"
          className={`h-8 min-w-0 justify-start overflow-hidden rounded-lg border-0 inset-ring inset-ring-border group-data-[collapsible=icon]:inset-ring-0 bg-background font-normal text-muted-foreground shadow-none transition-[margin,background-color,border-color] has-[>svg]:px-2 max-md:mr-12 max-md:h-12 max-md:text-base group-data-[collapsible=icon]:px-2! group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:hover:bg-accent dark:group-data-[collapsible=icon]:bg-transparent dark:group-data-[collapsible=icon]:hover:bg-accent ${sidebarMotion}`}
        >
          <Search className="text-muted-foreground transition-colors group-data-[collapsible=icon]:text-foreground motion-reduce:transition-none" />
          <span
            aria-hidden={rail}
            className={`flex min-w-0 flex-1 items-center justify-between overflow-hidden ${sidebarLabel}`}
          >
            <span className="min-w-0 overflow-hidden">{t("quickFind")}</span>
            <Kbd aria-hidden className="min-w-0 overflow-hidden pointer-coarse:hidden">
              {shortcut}
            </Kbd>
          </span>
        </Button>
      </SidebarHeader>
      <SidebarContent className="overflow-hidden">
        <ScrollArea className="min-h-0 h-full [&_[data-slot=scroll-area-viewport]>div]:block!">
          <nav
            aria-label={t("menu")}
            className="group-data-[collapsible=icon]:[&>[data-slot=sidebar-group]:not(:first-child)]:pt-0 group-data-[collapsible=icon]:[&>[data-slot=sidebar-group]:not(:last-child)]:pb-0"
          >
            {Array.from(new Set(visible.map((g) => g.label))).map((label) => (
              <SidebarGroup key={label} className={`transition-[padding] ${sidebarMotion}`}>
                <SidebarGroupLabel aria-hidden={rail}>{t(label)}</SidebarGroupLabel>
                <SidebarMenu className="gap-0">
                  {visible
                    .filter((g) => g.label === label)
                    .map((g) => (
                      <NavMain
                        key={guildId + g.title}
                        guildId={guildId}
                        title={g.title}
                        items={g.items}
                        section={section}
                        onSelect={onSelect}
                      />
                    ))}
                </SidebarMenu>
              </SidebarGroup>
            ))}
          </nav>
          <NavSecondary items={links} />
        </ScrollArea>
      </SidebarContent>
    </Sidebar>
  );
}
