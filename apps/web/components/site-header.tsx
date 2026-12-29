"use client";
import { useTranslations } from "next-intl";
import { createLucideIcon, Sun } from "lucide-react";
import { SidebarTrigger, useSidebar } from "./ui/sidebar";
import { ServerPicker, type Server } from "./server-picker";
import { Separator } from "./ui/separator";
import { Button } from "./ui/button";
import { LanguageMenu } from "./language-menu";
import { NavUser, type Account } from "./nav-user";
import { usePanelTheme } from "@/features/dashboard/theme";
import type { Section } from "@/features/dashboard/sections";
// Sharp crescent, matching the original 24-unit icon grid.
const Moon = createLucideIcon("moon", [
  ["path", { d: "M12 3 A6 6 0 0 0 21 12 A9 9 0 1 1 12 3 Z", key: "arc" }],
]);
type Props = {
  serverPicker: { guilds: Server[]; id: string; choose: (id: string) => void };
  user: Account;
  available: boolean;
  notices?: React.ReactNode;
  onSelect: (s: Section) => void;
};
export function SiteHeader({ serverPicker, user, available, onSelect, notices }: Props) {
  const t = useTranslations(),
    { isMobile, open, openMobile } = useSidebar(),
    { night, toggle } = usePanelTheme();
  return (
    <header className="sticky top-0 z-30 flex h-(--header-height) shrink-0 items-center gap-2 border-b border-border bg-background/80 px-4 max-md:gap-1 max-md:px-1 backdrop-blur-md md:rounded-t-[inherit] md:[corner-shape:inherit]">
      <SidebarTrigger
        aria-label={t("toggleSidebar")}
        aria-expanded={isMobile ? openMobile : open}
        className="size-8 max-md:size-12"
      />
      {isMobile && (
        <div className="min-w-0 flex-1">
          <ServerPicker {...serverPicker} />
        </div>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-2 max-md:gap-0">
        {notices}
        {!isMobile && (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("nightMode")}
              aria-pressed={night}
              onClick={toggle}
              className="size-8"
            >
              {night ? <Sun /> : <Moon />}
            </Button>
            <LanguageMenu compact />
            <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />
          </>
        )}
        <NavUser user={user} available={available} onSelect={onSelect} />
      </div>
    </header>
  );
}
