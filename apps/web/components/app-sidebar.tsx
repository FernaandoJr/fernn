"use client";
import { useLocale, useTranslations } from "next-intl";
import { AddLineDuotone } from "@icons-d2/react/icons/add-line-duotone";
import { BookLineDuotone } from "@icons-d2/react/icons/book-line-duotone";
import { FileTerminalLineDuotone } from "@icons-d2/react/icons/file-terminal-line-duotone";
import { MagnifierLineDuotone } from "@icons-d2/react/icons/magnifier-line-duotone";
import { ServerPicker, type Server } from "./server-picker";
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
  SidebarMenuItem,
  sidebarLabel,
  sidebarMotion,
  useSidebar,
} from "./ui/sidebar";

export function AppSidebar({
  guildId,
  guilds,
  choose,
  section,
  admin,
  available,
  onSelect,
  onSearch,
}: {
  guildId: string;
  guilds: Server[];
  choose: (id: string) => void;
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
    {
      title: t("commands"),
      icon: <FileTerminalLineDuotone className="text-teal-700/85 dark:text-teal-300" />,
      url: "/" + locale + "/commands",
    },
    {
      title: t("guides"),
      icon: <BookLineDuotone className="text-indigo-700/85 dark:text-indigo-300" />,
      url: "/" + locale + "/guides",
    },
  ];
  return (
    <Sidebar variant="inset" mobileTitle={t("menu")} closeLabel={t("close")} collapsible="icon">
      <SidebarHeader className="gap-2 pb-2">
        <SidebarMenu>
          <SidebarMenuItem className="max-md:mr-9">
            <ServerPicker guilds={guilds} id={guildId} choose={choose} />
          </SidebarMenuItem>
        </SidebarMenu>
        <Button
          onClick={() => {
            setOpenMobile(false);
            onSearch();
          }}
          aria-label={rail ? t("findAll") : undefined}
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+k Meta+k"
          variant="outline"
          className={`h-8 min-w-0 justify-start overflow-hidden rounded-lg border-border bg-background font-normal text-muted-foreground shadow-none transition-[margin,background-color,border-color] has-[>svg]:px-[7px] max-md:text-base group-data-[collapsible=icon]:mr-0.5 group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:hover:bg-accent dark:group-data-[collapsible=icon]:bg-transparent dark:group-data-[collapsible=icon]:hover:bg-accent ${sidebarMotion}`}
        >
          <MagnifierLineDuotone className="text-foreground opacity-50 transition-opacity group-data-[collapsible=icon]:opacity-100 motion-reduce:transition-none" />
          <span
            aria-hidden={rail}
            className={`flex min-w-0 flex-1 items-center justify-between overflow-hidden ${sidebarLabel}`}
          >
            <span className="min-w-0 overflow-hidden">{t("quickFind")}</span>
            <Kbd aria-hidden className="min-w-0 overflow-hidden after:content-['⌘K']" />
          </span>
        </Button>
      </SidebarHeader>
      <SidebarContent className="overflow-hidden">
        <ScrollArea className="min-h-0 h-full [&_[data-slot=scroll-area-viewport]>div]:block!">
          <nav
            aria-label={t("menu")}
            className="group-data-[collapsible=icon]:[&>[data-slot=sidebar-group]:not(:first-child)]:pt-0 group-data-[collapsible=icon]:[&>[data-slot=sidebar-group]:not(:last-child)]:pb-0"
          >
            {Array.from(new Set(visible.map((g) => g.label))).map((label) => (
              <SidebarGroup key={label} className={`transition-[padding] ${sidebarMotion}`}>
                <SidebarGroupLabel aria-hidden={rail}>{t(label)}</SidebarGroupLabel>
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
        <Button
          asChild
          size="sm"
          className="w-full gap-0 overflow-hidden px-0 has-[>svg]:px-0 motion-reduce:transition-none"
        >
          <a href={invite} aria-label={t("invite")}>
            <span className="flex w-full items-center justify-center overflow-clip">
              <AddLineDuotone />
              <span
                className={`grid grid-cols-[1fr] transition-[grid-template-columns] group-data-[collapsible=icon]:grid-cols-[0fr] ${sidebarMotion}`}
              >
                <span
                  data-slot="invite-caption"
                  className="min-w-0 transition-opacity delay-150 duration-[90ms] group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:delay-0 group-data-[collapsible=icon]:duration-[45ms] motion-reduce:transition-none"
                >
                  <span className="pl-1.5">{t("invite")}</span>
                </span>
              </span>
            </span>
          </a>
        </Button>
      </SidebarFooter>
    </Sidebar>
  );
}
