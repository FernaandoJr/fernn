"use client";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { BookOpen, Terminal, Plus, Search } from "lucide-react";
import { BrandIcon } from "./brand";
import { NavMain } from "./nav-main";
import { NavSecondary } from "./nav-secondary";
import { invite } from "@/lib/invite";
import { visibleGroups, type Section } from "@/features/dashboard/sections";
import { ScrollArea } from "./ui/scroll-area";
import { Kbd } from "./ui/kbd";
import { Button } from "./ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "./ui/sidebar";

export function AppSidebar({
  guildId,
  section,
  admin,
  available,
  onSelect,
  onSearch,
}: {
  guildId: string;
  section: Section;
  admin: boolean;
  available: boolean;
  onSelect: (section: Section) => void;
  onSearch: () => void;
}) {
  const t = useTranslations(),
    locale = useLocale(),
    { isMobile, state, setOpenMobile } = useSidebar();
  const rail = !isMobile && state === "collapsed";
  const visible = available ? visibleGroups(admin) : [];
  const links = [
    { title: t("commands"), icon: Terminal, url: "/" + locale + "/commands" },
    { title: t("guides"), icon: BookOpen, url: "/" + locale + "/guides" },
  ];
  return (
    <Sidebar variant="inset" mobileTitle={t("menu")} closeLabel={t("close")} collapsible="icon">
      <SidebarHeader className="gap-2 pb-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="h-10 gap-3 group-data-[collapsible=icon]:p-0!">
              <Link href={"/" + locale} aria-label={t("branding") + " · " + t("backSite")}>
                <BrandIcon className="size-6 rounded-md group-data-[collapsible=icon]:size-8" />
                {!rail && <span className="font-semibold">{t("branding")}</span>}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <Button
          onClick={() => {
            setOpenMobile(false);
            onSearch();
          }}
          aria-label={rail ? t("findAll") : undefined}
          aria-keyshortcuts="Control+k Meta+k"
          variant={rail ? "ghost" : "outline"}
          className={
            rail
              ? "size-8"
              : "mx-2 h-8 justify-start rounded-lg border-border bg-background has-[>svg]:px-[7px] font-normal text-muted-foreground shadow-none max-md:text-base"
          }
        >
          <Search className={rail ? undefined : "text-foreground opacity-50"} />
          {!rail && (
            <>
              {t("quickFind")}
              <Kbd aria-hidden className="ml-auto">
                ⌘K
              </Kbd>
            </>
          )}
        </Button>
      </SidebarHeader>
      <SidebarContent className="overflow-hidden">
        <ScrollArea className="min-h-0 h-full">
          <nav
            aria-label={t("menu")}
            className={
              rail
                ? "[&>[data-slot=sidebar-group]:not(:first-child)]:pt-0 [&>[data-slot=sidebar-group]:not(:last-child)]:pb-0"
                : undefined
            }
          >
            {Array.from(new Set(visible.map((g) => g.label))).map((label) => (
              <SidebarGroup key={label}>
                {!rail && <SidebarGroupLabel>{t(label)}</SidebarGroupLabel>}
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
      <SidebarFooter>
        <Button asChild size={rail ? "icon-sm" : "sm"} className="w-full">
          <a href={invite} aria-label={t("invite")}>
            <Plus />
            {!rail && t("invite")}
          </a>
        </Button>
      </SidebarFooter>
    </Sidebar>
  );
}
