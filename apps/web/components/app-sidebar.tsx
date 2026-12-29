"use client";

import * as React from "react";
import {
  IconDashboard,
  IconUser,
  IconTrophy,
  IconPalette,
  IconWorld,
  IconChartBar,
  IconHandStop,
  IconDoorExit,
  IconSparkles,
  IconTags,
  IconMoodSmile,
  IconMicrophone,
  IconShieldCheck,
  IconShieldExclamation,
  IconLock,
  IconHistory,
  IconBroadcast,
  IconListDetails,
  IconBook,
  IconTerminal2,
} from "@tabler/icons-react";
import { useTranslations, useLocale } from "next-intl";
import Link from "next/link";
import { BrandIcon } from "./brand";
import type { Account } from "./nav-user";
export type { Account } from "./nav-user";
import { NavMain } from "@/components/nav-main";
import { NavSecondary } from "@/components/nav-secondary";
import { NavUser } from "@/components/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

const sections = {
  overview: IconDashboard,
  profile: IconUser,
  ranking: IconTrophy,
  card: IconPalette,
  language: IconWorld,
  statistics: IconChartBar,
  welcome: IconHandStop,
  farewell: IconDoorExit,
  levels: IconSparkles,
  roles: IconTags,
  reaction: IconMoodSmile,
  voice: IconMicrophone,
  protection: IconShieldCheck,
  raid: IconShieldExclamation,
  logs: IconLock,
  moderation: IconHistory,
  events: IconBroadcast,
  audit: IconListDetails,
};
export type Section = keyof typeof sections;
const groups = [
  { title: "panel", items: ["overview", "ranking", "statistics"] },
  { title: "accountMenu", items: ["profile", "card", "language"] },
  { title: "community", items: ["welcome", "farewell", "levels", "roles", "reaction", "voice"] },
  { title: "safety", items: ["moderation", "protection", "raid", "logs", "events", "audit"] },
] as const satisfies readonly { title: string; items: readonly Section[] }[];
const personal = new Set<Section>(["overview", "ranking", "profile", "card", "language"]);
export function canShow(section: Section, admin: boolean) {
  return admin || personal.has(section);
}

export function AppSidebar({
  account,
  section,
  admin,
  available,
  onSelect,
  ...props
}: Omit<React.ComponentProps<typeof Sidebar>, "onSelect"> & {
  account: Account;
  section: Section;
  admin: boolean;
  available: boolean;
  onSelect: (section: Section) => void;
}) {
  const t = useTranslations(),
    locale = useLocale();
  const links = [
    { title: t("commands"), icon: IconTerminal2, url: "/" + locale + "/commands" },
    { title: t("guides"), icon: IconBook, url: "/" + locale + "/guides" },
  ];
  return (
    <Sidebar mobileTitle={t("menu")} closeLabel={t("close")} collapsible="offcanvas" {...props}>
      <SidebarHeader className="max-md:pr-12">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="h-10 data-[slot=sidebar-menu-button]:p-1.5!">
              <Link href={"/" + locale} aria-label={t("backSite")}>
                <BrandIcon className="size-8" />
                <span className="text-base font-semibold">{t("branding")}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label={t("menu")}>
          {groups.map(({ title, items }, index) => {
            const options = available
              ? items
                  .filter((key) => canShow(key, admin))
                  .map((key) => ({ key, title: t(key), icon: sections[key] }))
              : [];
            return options.length || index === 0 ? (
              <NavMain
                key={title}
                quick={index === 0}
                section={section}
                onSelect={onSelect}
                label={t(title)}
                items={options}
              />
            ) : null;
          })}
        </nav>
        <NavSecondary items={links} className="mt-auto" />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={account} />
      </SidebarFooter>
    </Sidebar>
  );
}
