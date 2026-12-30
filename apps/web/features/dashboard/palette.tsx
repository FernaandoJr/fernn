"use client";
import { Fragment } from "react";
import type { IconComponent } from "@icons-d2/react/create-icon";
import { BookLineDuotone } from "@icons-d2/react/icons/book-line-duotone";
import { CalendarDateLineDuotone } from "@icons-d2/react/icons/calendar-date-line-duotone";
import { ChartLineDuotone } from "@icons-d2/react/icons/chart-line-duotone";
import { CupLineDuotone } from "@icons-d2/react/icons/cup-line-duotone";
import { EraserLineDuotone } from "@icons-d2/react/icons/eraser-line-duotone";
import { FileTerminalLineDuotone } from "@icons-d2/react/icons/file-terminal-line-duotone";
import { FileTextLineDuotone } from "@icons-d2/react/icons/file-text-line-duotone";
import { GalleryLineDuotone } from "@icons-d2/react/icons/gallery-line-duotone";
import { GraphUpLineDuotone } from "@icons-d2/react/icons/graph-up-line-duotone";
import { HandHeartLineDuotone } from "@icons-d2/react/icons/hand-heart-line-duotone";
import { HistoryLineDuotone } from "@icons-d2/react/icons/history-line-duotone";
import { ListCheckLineDuotone } from "@icons-d2/react/icons/list-check-line-duotone";
import { LogoutLineDuotone } from "@icons-d2/react/icons/logout-line-duotone";
import { MicrophoneLineDuotone } from "@icons-d2/react/icons/microphone-line-duotone";
import { RefreshLineDuotone } from "@icons-d2/react/icons/refresh-line-duotone";
import { ServerLineDuotone } from "@icons-d2/react/icons/server-line-duotone";
import { ShieldCheckLineDuotone } from "@icons-d2/react/icons/shield-check-line-duotone";
import { ShieldWarningLineDuotone } from "@icons-d2/react/icons/shield-warning-line-duotone";
import { SirenLineDuotone } from "@icons-d2/react/icons/siren-line-duotone";
import { SmileCircleLineDuotone } from "@icons-d2/react/icons/smile-circle-line-duotone";
import { TagLineDuotone } from "@icons-d2/react/icons/tag-line-duotone";
import { TranslationLineDuotone } from "@icons-d2/react/icons/translation-line-duotone";
import { UserIdLineDuotone } from "@icons-d2/react/icons/user-id-line-duotone";
import { UserRoundedLineDuotone } from "@icons-d2/react/icons/user-rounded-line-duotone";
import { WidgetLineDuotone } from "@icons-d2/react/icons/widget-line-duotone";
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
const sectionIcons: Record<Section, IconComponent> = {
  overview: WidgetLineDuotone,
  ranking: CupLineDuotone,
  statistics: ChartLineDuotone,
  profile: UserRoundedLineDuotone,
  card: UserIdLineDuotone,
  language: TranslationLineDuotone,
  welcome: HandHeartLineDuotone,
  farewell: LogoutLineDuotone,
  levels: GraphUpLineDuotone,
  roles: TagLineDuotone,
  reaction: SmileCircleLineDuotone,
  voice: MicrophoneLineDuotone,
  moderation: ShieldCheckLineDuotone,
  protection: ShieldWarningLineDuotone,
  raid: SirenLineDuotone,
  logs: FileTextLineDuotone,
  events: CalendarDateLineDuotone,
  audit: HistoryLineDuotone,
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
      className="rounded-[8px] border-border text-base motion-reduce:animate-none! [&_[cmdk-group-heading]]:text-foreground/70! **:data-[selected=true]:bg-muted **:data-selected:bg-transparent [&_[data-slot=command-input-wrapper]]:pr-12 [&_[cmdk-item]]:cursor-pointer [&_[cmdk-root]]:min-w-0"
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
              icon={ListCheckLineDuotone}
              title={t("setupGuide")}
              aliases={["setup", t("overview")]}
              shortcut={5}
              run={() => finish(showGuide)}
            />
          )}
          {pages.includes("welcome") && (
            <Result
              id="image"
              icon={GalleryLineDuotone}
              title={t("welcome") + " · " + t("preview")}
              aliases={["welcome image", t("reception")]}
              shortcut={6}
              run={imageSettings}
            />
          )}
          {refresh && (
            <Result
              id="refresh"
              icon={RefreshLineDuotone}
              title={t("refresh")}
              aliases={["refresh", t("panel")]}
              shortcut={7}
              run={() => finish(refresh)}
            />
          )}
          <Result
            id="guides"
            icon={BookLineDuotone}
            title={t("guides")}
            aliases={["guides welcome", t("welcome")]}
            shortcut={8}
            run={() => link("guides")}
          />
          {last.length > 0 && (
            <Result
              id="clear"
              icon={EraserLineDuotone}
              title={t("clearRecentPages")}
              run={clearRecent}
            />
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
                  icon={ServerLineDuotone}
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
              icon={FileTerminalLineDuotone}
              run={() => link("commands#" + encodeURIComponent(c.name[locale]))}
            />
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
