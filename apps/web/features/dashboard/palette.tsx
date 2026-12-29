"use client";
import { Fragment } from "react";
import {
  BookOpen,
  Eraser,
  Server as ServerIcon,
  Terminal,
  Image,
  RefreshCw,
  ListChecks,
  LayoutDashboard,
  Trophy,
  ChartColumn,
  UserRound,
  IdCard,
  Languages,
  Hand,
  LogOut,
  ChartNoAxesColumnIncreasing,
  Tags,
  SmilePlus,
  Mic,
  ShieldCheck,
  ShieldAlert,
  Siren,
  ScrollText,
  CalendarDays,
  History,
  type LucideIcon,
} from "lucide-react";
import { Result, runShortcut } from "./palette-results";
import { paletteScore } from "./palette-search";
import { useLocale, useTranslations } from "next-intl";
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandGroup,
  CommandEmpty,
  CommandSeparator,
} from "@/components/ui/command";
import commands from "@/lib/commands.json";
import type { Locale } from "@/lib/locales";
import type { Server } from "@/components/server-picker";
import { visibleGroups, type Section } from "./sections";
const sectionIcons: Record<Section, LucideIcon> = {
  overview: LayoutDashboard,
  ranking: Trophy,
  statistics: ChartColumn,
  profile: UserRound,
  card: IdCard,
  language: Languages,
  welcome: Hand,
  farewell: LogOut,
  levels: ChartNoAxesColumnIncreasing,
  roles: Tags,
  reaction: SmilePlus,
  voice: Mic,
  moderation: ShieldCheck,
  protection: ShieldAlert,
  raid: Siren,
  logs: ScrollText,
  events: CalendarDays,
  audit: History,
};
type Props = {
  clearRecent: () => void;
  admin: boolean;
  available: boolean;
  recent: Section[];
  guilds: Server[];
  choose: (id: string) => void;
  select: (key: Section) => void;
  close: () => void;
  refresh?: () => void;
  showGuide?: () => void;
};
export default function Palette({
  admin,
  available,
  recent,
  clearRecent,
  guilds,
  choose,
  select,
  close,
  refresh,
  showGuide,
}: Props) {
  const t = useTranslations(),
    locale = useLocale() as Locale;
  const groups = available ? visibleGroups(admin) : [];
  const pages = groups.flatMap((group) => group.items);
  const last = recent.filter((key) => pages.includes(key));
  const shortcuts: Partial<Record<Section, number>> = {
    overview: 1,
    ranking: 2,
    statistics: 3,
    profile: 4,
  };
  function pageResult(key: Section) {
    const group = groups.find((group) => group.items.includes(key))!;
    return (
      <Result
        key={key}
        id={"section:" + key}
        title={t(key)}
        icon={sectionIcons[key]}
        aliases={[key, t(group.label), t(group.title)]}
        shortcut={shortcuts[key]}
        run={() => finish(() => select(key))}
      />
    );
  }
  const navigation = pages.filter((key) => shortcuts[key] && !last.includes(key));
  const rest = groups
    .map((group) => ({
      title: group.title,
      items: group.items.filter((key) => !shortcuts[key] && !last.includes(key)),
    }))
    .filter((group) => group.items.length);
  function finish(fn: () => void) {
    close();
    fn();
  }
  function imageSettings() {
    finish(() => select("welcome"));
    const focus = () => {
      const input = document.querySelector<HTMLElement>('main input[type="file"]');
      if (!input) return false;
      input.scrollIntoView({ block: "center" });
      input.focus({ preventScroll: true });
      return true;
    };
    requestAnimationFrame(() => {
      if (focus()) return;
      const observer = new MutationObserver(() => {
        if (focus()) observer.disconnect();
      });
      observer.observe(document.body, { subtree: true, childList: true });
      setTimeout(() => observer.disconnect(), 3000);
    });
  }
  function link(path: string) {
    finish(() => window.location.assign("/" + locale + "/" + path));
  }
  return (
    <CommandDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t("findAll")}
      description={t("palettePlaceholder")}
      className="rounded-[8px] border-border text-base motion-reduce:animate-none! [&_[cmdk-group-heading]]:text-foreground/70! **:data-[selected=true]:bg-muted **:data-selected:bg-transparent [&_[data-slot=command-input-wrapper]]:border-border [&_[data-slot=command-input-wrapper]]:pr-12 [&_[cmdk-item]]:cursor-pointer [&_[cmdk-root]]:min-w-0"
      filter={paletteScore}
    >
      <CommandInput
        aria-label={t("findAll")}
        placeholder={t("palettePlaceholder")}
        onKeyDown={runShortcut}
      />
      <CommandList className="max-h-[min(300px,calc(100dvh-7rem))]">
        <CommandEmpty>{t("empty")}</CommandEmpty>
        {last.length > 0 && (
          <>
            <CommandGroup heading={t("recentPages")}>{last.map(pageResult)}</CommandGroup>
            <CommandSeparator aria-hidden />
          </>
        )}
        {navigation.length > 0 && (
          <>
            <CommandGroup heading={t("navigation")}>{navigation.map(pageResult)}</CommandGroup>
            <CommandSeparator aria-hidden />
          </>
        )}
        <CommandGroup heading={t("quickActions")}>
          {admin && available && showGuide && (
            <Result
              id="setup"
              icon={ListChecks}
              title={t("setupGuide")}
              aliases={["setup", t("overview")]}
              shortcut={5}
              run={() => finish(showGuide)}
            />
          )}
          {pages.includes("welcome") && (
            <Result
              id="image"
              icon={Image}
              title={t("welcome") + " · " + t("preview")}
              aliases={["welcome image", t("reception")]}
              shortcut={6}
              run={imageSettings}
            />
          )}
          {refresh && (
            <Result
              id="refresh"
              icon={RefreshCw}
              title={t("refresh")}
              aliases={["refresh", t("panel")]}
              shortcut={7}
              run={() => finish(refresh)}
            />
          )}
          <Result
            id="guides"
            icon={BookOpen}
            title={t("guides")}
            aliases={["guides welcome", t("welcome")]}
            shortcut={8}
            run={() => link("guides")}
          />
          {last.length > 0 && (
            <Result id="clear" icon={Eraser} title={t("clearRecentPages")} run={clearRecent} />
          )}
        </CommandGroup>
        {rest.map((group) => (
          <Fragment key={group.title}>
            <CommandSeparator aria-hidden />
            <CommandGroup heading={t(group.title)}>{group.items.map(pageResult)}</CommandGroup>
          </Fragment>
        ))}
        {guilds.length > 0 && (
          <>
            <CommandSeparator aria-hidden />
            <CommandGroup heading={t("servers")}>
              {guilds.map((g) => (
                <Result
                  key={g.id}
                  id={"guild:" + g.id}
                  title={g.name}
                  icon={ServerIcon}
                  aliases={["guild", g.id, g.installed ? t("servers") : t("invite")]}
                  run={() => finish(() => choose(g.id))}
                />
              ))}
            </CommandGroup>
          </>
        )}
        <CommandSeparator aria-hidden />
        <CommandGroup heading={t("commands")}>
          {commands.map((c) => (
            <Result
              key={c.name["en-US"]}
              id={"command:" + c.name["en-US"]}
              title={"/" + c.name[locale]}
              aliases={["command", ...Object.values(c.name), c.description[locale]]}
              icon={Terminal}
              run={() => link("commands#" + encodeURIComponent(c.name[locale]))}
            />
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
