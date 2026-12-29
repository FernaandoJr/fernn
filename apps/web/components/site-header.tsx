"use client";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";
import { SidebarTrigger, useSidebar } from "./ui/sidebar";
import { Separator } from "./ui/separator";
import { Button } from "./ui/button";
import { Choice } from "./choice";
import { LanguageMenu } from "./language-menu";

export type Server = { name: string; id: string; installed: boolean };
type Props = {
  guilds: Server[];
  id: string;
  choose: (id: string) => void;
  title: string;
  loading: boolean;
  refresh?: () => void;
};
export function SiteHeader({ guilds, id, choose, title, loading, refresh }: Props) {
  const t = useTranslations(),
    { isMobile, open, openMobile } = useSidebar();
  return (
    <header className="flex min-h-(--header-height) bg-background sticky top-0 z-10 md:rounded-t-xl shrink-0 items-center gap-2 border-b border-border transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full min-w-0 flex-wrap items-center gap-1 px-4 py-2 lg:gap-2 lg:px-6">
        <SidebarTrigger
          aria-label={t("toggleSidebar")}
          aria-expanded={isMobile ? openMobile : open}
          className="-ml-1 size-9"
        />
        <Separator
          orientation="vertical"
          className="mx-2 hidden lg:block data-[orientation=vertical]:h-4"
        />
        <h1
          tabIndex={-1}
          className="min-w-0 truncate text-base font-medium max-lg:order-last max-lg:w-full max-lg:py-1"
        >
          {title}
        </h1>
        <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1 lg:gap-2">
          {guilds.length > 0 && (
            <Choice compact label={t("server")} value={id} onChange={choose} options={guilds} />
          )}
          {refresh && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("refresh")}
              disabled={loading}
              onClick={refresh}
            >
              <RefreshCw className={loading ? "motion-safe:animate-spin" : undefined} />
            </Button>
          )}
          <LanguageMenu />
        </div>
      </div>
    </header>
  );
}
