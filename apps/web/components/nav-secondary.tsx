"use client";

import Link from "next/link";
import * as React from "react";
import { type LucideIcon as Icon } from "lucide-react";

import {
  SidebarGroup,
  SidebarGroupContent,
  sidebarLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

export function NavSecondary({
  items,
  ...props
}: {
  items: {
    title: string;
    url: string;
    icon: Icon;
  }[];
} & React.ComponentPropsWithoutRef<typeof SidebarGroup>) {
  return (
    <SidebarGroup {...props}>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton
                className="max-md:h-12"
                asChild
                tooltip={item.title}
                aria-label={item.title}
              >
                <Link href={item.url}>
                  <item.icon />
                  <span className={sidebarLabel}>{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
