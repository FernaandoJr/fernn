"use client";
import {
  ChevronRight,
  ChartPie,
  UserRound,
  Hand,
  Trophy,
  Tags,
  Mic,
  ShieldCheck,
  History,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { useDashboardStore, type DraftKey } from "@/stores/dashboard";
import { type Section, type groups } from "@/features/dashboard/sections";
import {
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "./ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Button } from "./ui/button";

const icons = {
  panel: ChartPie,
  openAccount: UserRound,
  reception: Hand,
  levels: Trophy,
  roles: Tags,
  voice: Mic,
  safety: ShieldCheck,
  records: History,
};
type Group = (typeof groups)[number]["title"];
function Marker({ guild, items }: { guild: string; items: Section[] }) {
  const dirty = useStore(useDashboardStore(), (s) =>
    items.some((k) => !!s.drafts[guild]?.[k as DraftKey]),
  );
  const t = useTranslations();
  return dirty ? (
    <span className="absolute right-1 top-1 size-1.5 rounded-full bg-primary" title={t("unsaved")}>
      <span className="sr-only">{t("unsaved")}</span>
    </span>
  ) : null;
}
export function NavMain({
  title,
  items,
  guildId,
  section,
  onSelect,
}: {
  title: Group;
  items: Section[];
  guildId: string;
  section: Section;
  onSelect: (key: Section) => void;
}) {
  const t = useTranslations(),
    Icon = icons[title],
    { state, isMobile, setOpenMobile } = useSidebar();
  const rail = !isMobile && state === "collapsed";
  const active = items.includes(section);
  const [open, setOpen] = useState(active);
  useEffect(() => {
    if (active) setOpen(true);
  }, [active, section]);
  function go(key: Section) {
    setOpenMobile(false);
    onSelect(key);
  }
  const label = t(title);
  const single = items.length === 1 ? items[0] : undefined;
  const row = (
    <SidebarMenuButton
      aria-label={label}
      className="relative data-[active=true]:font-normal"
      tooltip={label}
      isActive={active && (rail || !!single)}
      aria-current={single && active ? "page" : undefined}
      onClick={single ? () => go(single) : undefined}
    >
      <Icon />
      {!rail && (
        <>
          <span className="truncate">{label}</span>
          {!single && (
            <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/branch:rotate-90" />
          )}
        </>
      )}
      {(rail || !open || single) && <Marker guild={guildId} items={items} />}
    </SidebarMenuButton>
  );
  return (
    <SidebarMenuItem>
      {single ? (
        row
      ) : rail ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>{row}</DropdownMenuTrigger>
          <DropdownMenuContent
            side="right"
            align="start"
            sideOffset={4}
            className="min-w-36 rounded-lg border-border"
          >
            <DropdownMenuLabel className="text-xs text-muted-foreground">{label}</DropdownMenuLabel>
            {items.map((k) => (
              <DropdownMenuItem
                key={k}
                aria-current={k === section ? "page" : undefined}
                onSelect={() => go(k)}
                className="relative h-7"
              >
                {t(k)}
                <Marker guild={guildId} items={[k]} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <Collapsible className="group/branch" open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger asChild>{row}</CollapsibleTrigger>
          <CollapsibleContent>
            <SidebarMenuSub className="my-0 gap-1 py-0.5">
              {items.map((k) => (
                <SidebarMenuSubItem key={k}>
                  <SidebarMenuSubButton asChild isActive={k === section}>
                    <Button
                      variant="ghost"
                      aria-label={t(k)}
                      aria-current={k === section ? "page" : undefined}
                      onClick={() => go(k)}
                      className="relative h-7 w-full justify-start px-2 font-normal max-md:min-h-9"
                    >
                      <span className="truncate">{t(k)}</span>
                      <Marker guild={guildId} items={[k]} />
                    </Button>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              ))}
            </SidebarMenuSub>
          </CollapsibleContent>
        </Collapsible>
      )}
    </SidebarMenuItem>
  );
}
