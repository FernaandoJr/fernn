"use client";
import { useTranslations } from "next-intl";
import { Moon, Sun } from "lucide-react";
import { SidebarTrigger, useSidebar } from "./ui/sidebar";
import { Separator } from "./ui/separator";
import { Button } from "./ui/button";
import { LanguageMenu } from "./language-menu";
import { NavUser, type Account } from "./nav-user";
import { ServerPicker, type Server } from "./server-picker";
import { usePanelTheme } from "@/features/dashboard/theme";
import type { Section } from "@/features/dashboard/sections";
export type { Server } from "./server-picker";
type Props = {
  guilds: Server[];
  id: string;
  choose: (id: string) => void;
  user: Account;
  available: boolean;
  notices?: React.ReactNode;
  onSelect: (s: Section) => void;
};
export function SiteHeader({ guilds, id, choose, user, available, onSelect, notices }: Props) {
  const t = useTranslations(),
    { isMobile, open, openMobile } = useSidebar(),
    { night, toggle } = usePanelTheme();
  return (
    <header className="sticky top-0 z-30 flex h-(--header-height) shrink-0 items-center gap-1.5 border-b border-border bg-background/80 px-3 backdrop-blur-md md:rounded-t-xl">
      <SidebarTrigger
        aria-label={t("toggleSidebar")}
        aria-expanded={isMobile ? openMobile : open}
        className="size-8"
      />
      {guilds.length > 0 && <ServerPicker guilds={guilds} id={id} choose={choose} />}
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <LanguageMenu compact />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("nightMode")}
          aria-pressed={night}
          onClick={toggle}
          className="md:size-7"
        >
          {night ? <Sun /> : <Moon />}
        </Button>
        {notices}
        <Separator
          orientation="vertical"
          className="mx-1 data-[orientation=vertical]:h-4 sm:mx-2"
        />
        <NavUser user={user} available={available} onSelect={onSelect} />
      </div>
    </header>
  );
}
