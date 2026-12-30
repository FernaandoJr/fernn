"use client";
import { useTranslations } from "next-intl";
import { MoonLineDuotone } from "@icons-d2/react/icons/moon-line-duotone";
import { SunLineDuotone } from "@icons-d2/react/icons/sun-line-duotone";
import { SidebarTrigger, useSidebar } from "./ui/sidebar";
import { Separator } from "./ui/separator";
import { Button } from "./ui/button";
import { LanguageMenu } from "./language-menu";
import { NavUser, type Account } from "./nav-user";
import { usePanelTheme } from "@/features/dashboard/theme";
import type { Section } from "@/features/dashboard/sections";
type Props = {
  user: Account;
  available: boolean;
  notices?: React.ReactNode;
  onSelect: (s: Section) => void;
};
export function SiteHeader({ user, available, onSelect, notices }: Props) {
  const t = useTranslations(),
    { isMobile, open, openMobile } = useSidebar(),
    { night, toggle } = usePanelTheme();
  return (
    <header className="sticky top-0 z-30 flex h-(--header-height) shrink-0 items-center gap-1.5 border-b border-border bg-background/80 pr-2 pl-3 backdrop-blur-md md:rounded-t-[inherit] md:[corner-shape:inherit]">
      <SidebarTrigger
        aria-label={t("toggleSidebar")}
        aria-expanded={isMobile ? openMobile : open}
        className="size-8 rounded-lg border-[1px] border-transparent bg-clip-padding hover:bg-muted focus-visible:border-[#a1a1a1] focus-visible:bg-muted focus-visible:ring-[#a1a1a1]/50 dark:focus-visible:border-[#737373] dark:focus-visible:ring-[#737373]/50"
      />
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {notices}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("nightMode")}
          aria-pressed={night}
          onClick={toggle}
          className="size-7"
        >
          {night ? <SunLineDuotone /> : <MoonLineDuotone />}
        </Button>
        <LanguageMenu compact />
        <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />
        <NavUser user={user} available={available} onSelect={onSelect} />
      </div>
    </header>
  );
}
