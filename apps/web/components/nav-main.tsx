"use client";
import { AltArrowRightLineDuotone } from "@icons-d2/react/icons/alt-arrow-right-line-duotone";
import { CupLineDuotone } from "@icons-d2/react/icons/cup-line-duotone";
import { HandHeartLineDuotone } from "@icons-d2/react/icons/hand-heart-line-duotone";
import { HistoryLineDuotone } from "@icons-d2/react/icons/history-line-duotone";
import { MicrophoneLineDuotone } from "@icons-d2/react/icons/microphone-line-duotone";
import { PieChartLineDuotone } from "@icons-d2/react/icons/pie-chart-line-duotone";
import { ShieldCheckLineDuotone } from "@icons-d2/react/icons/shield-check-line-duotone";
import { TagLineDuotone } from "@icons-d2/react/icons/tag-line-duotone";
import { UserRoundedLineDuotone } from "@icons-d2/react/icons/user-rounded-line-duotone";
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
  sidebarMotion,
  sidebarLabel,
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
  panel: <PieChartLineDuotone className="text-violet-700/85 dark:text-violet-300" />,
  openAccount: <UserRoundedLineDuotone className="text-blue-700/85 dark:text-blue-300" />,
  reception: <HandHeartLineDuotone className="text-rose-700/85 dark:text-rose-300" />,
  levels: <CupLineDuotone className="text-amber-700/85 dark:text-amber-300" />,
  roles: <TagLineDuotone className="text-fuchsia-700/85 dark:text-fuchsia-300" />,
  voice: <MicrophoneLineDuotone className="text-cyan-700/85 dark:text-cyan-300" />,
  safety: <ShieldCheckLineDuotone className="text-emerald-700/85 dark:text-emerald-300" />,
  records: <HistoryLineDuotone className="text-orange-700/85 dark:text-orange-300" />,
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
      {icons[title]}
      {(rail || !open || single) && <Marker guild={guildId} items={items} />}
    </SidebarMenuButton>
  );
  return (
    <SidebarMenuItem>
      <Collapsible className="group/branch" open={open} onOpenChange={setOpen}>
        <div className="relative">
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
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                  {label}
                </DropdownMenuLabel>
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
            <CollapsibleTrigger asChild>{row}</CollapsibleTrigger>
          )}
          {/* Keep the caption mounted while the interactive trigger changes. */}
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-y-0 right-2 left-8 flex min-w-0 items-center overflow-hidden text-sm ${sidebarLabel}`}
          >
            <span className="truncate">{label}</span>
            {!single && (
              <AltArrowRightLineDuotone className="ml-auto size-4 shrink-0 transition-transform duration-200 group-data-[state=open]/branch:rotate-90 motion-reduce:transition-none" />
            )}
          </span>
        </div>
        {!single && (
          <div
            inert={rail}
            aria-hidden={rail}
            className={`grid grid-rows-[1fr] transition-[grid-template-rows] group-data-[collapsible=icon]:grid-rows-[0fr] ${sidebarMotion}`}
          >
            <div className="min-h-0 overflow-hidden transition-opacity delay-[175ms] duration-[65ms] group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:delay-0 group-data-[collapsible=icon]:duration-[35ms] motion-reduce:transition-none">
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
            </div>
          </div>
        )}
      </Collapsible>
    </SidebarMenuItem>
  );
}
