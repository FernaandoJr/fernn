"use client";

import { IconCirclePlusFilled, IconBook, type Icon } from "@tabler/icons-react";

import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { invite } from "@/lib/invite";
import type { Section } from "./app-sidebar";
import { Button } from "@/components/ui/button";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  useSidebar,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

export function NavMain({
  items,
  label,
  section,
  onSelect,
  quick = false,
}: {
  items: { key: Section; title: string; icon: Icon }[];
  label: string;
  section: Section;
  onSelect: (section: Section) => void;
  quick?: boolean;
}) {
  const t = useTranslations(),
    locale = useLocale(),
    { setOpenMobile } = useSidebar();
  return (
    <SidebarGroup className="py-1">
      <SidebarGroupContent className="flex flex-col gap-0.5">
        {quick && (
          <SidebarMenu>
            <SidebarMenuItem className="flex items-center gap-2">
              <SidebarMenuButton
                asChild
                className="min-w-8 bg-primary text-primary-foreground duration-200 ease-linear hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground"
              >
                <a href={invite}>
                  <IconCirclePlusFilled />
                  <span>{t("invite")}</span>
                </a>
              </SidebarMenuButton>
              <Button
                size="icon"
                asChild
                className="size-8 group-data-[collapsible=icon]:opacity-0"
                variant="outline"
              >
                <Link href={"/" + locale + "/guides"} aria-label={t("guides")}>
                  <IconBook />
                </Link>
              </Button>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
        {items.length > 0 && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
        <SidebarMenu>
          {items.map((item) => (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton
                className="max-md:h-10"
                aria-current={item.key === section ? "page" : undefined}
                isActive={item.key === section}
                onClick={() => {
                  setOpenMobile(false);
                  onSelect(item.key);
                }}
              >
                {item.icon && <item.icon />}
                <span>{item.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
