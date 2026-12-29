"use client";
import {
  BookOpen,
  ArrowRight,
  Clock,
  Server as ServerIcon,
  Terminal,
  Image,
  RefreshCw,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandGroup,
  CommandItem,
  CommandEmpty,
} from "@/components/ui/command";
import commands from "@/lib/commands.json";
import type { Locale } from "@/lib/locales";
import type { Server } from "@/components/server-picker";
import { normalizeSearch, visibleGroups, type Section } from "./sections";
type Props = {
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
  guilds,
  choose,
  select,
  close,
  refresh,
  showGuide,
}: Props) {
  const t = useTranslations(),
    locale = useLocale() as Locale;
  const sections = available ? visibleGroups(admin).flatMap((g) => g.items) : [];
  const last = recent.filter((k) => sections.includes(k));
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
      description={t("quickFind")}
      className="sm:max-w-sm rounded-xl border-border text-sm [@media(min-height:600px)]:top-1/3 [@media(min-height:600px)]:translate-y-0"
      filter={(v, q) => (normalizeSearch(v).includes(normalizeSearch(q)) ? 1 : 0)}
      showCloseButton={false}
    >
      <CommandInput aria-label={t("findAll")} placeholder={t("quickFind")} />
      <CommandList className="max-h-[min(282px,65dvh)]">
        <CommandEmpty>{t("empty")}</CommandEmpty>
        {last.length > 0 && (
          <CommandGroup heading={t("recentPages")}>
            {last.map((k) => (
              <CommandItem
                key={k}
                value={"recent " + k + " " + t(k)}
                onSelect={() => finish(() => select(k))}
              >
                <Clock />
                {t(k)}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading={t("panel")}>
          {sections.map((k) => (
            <CommandItem
              key={k}
              value={"section " + k + " " + t(k)}
              onSelect={() => finish(() => select(k))}
            >
              <ArrowRight />
              {t(k)}
            </CommandItem>
          ))}
          {admin && available && showGuide && (
            <CommandItem value={"setup " + t("setupGuide")} onSelect={() => finish(showGuide)}>
              <ServerIcon />
              {t("setupGuide")}
            </CommandItem>
          )}
          {sections.includes("welcome") && (
            <CommandItem
              value={"welcome image " + t("welcome") + " " + t("preview")}
              onSelect={imageSettings}
            >
              <Image />
              {t("welcome")} · {t("preview")}
            </CommandItem>
          )}
          {refresh && (
            <CommandItem value={"refresh " + t("refresh")} onSelect={() => finish(refresh)}>
              <RefreshCw />
              {t("refresh")}
            </CommandItem>
          )}
        </CommandGroup>
        <CommandGroup heading={t("servers")}>
          {guilds.map((g) => (
            <CommandItem
              key={g.id}
              value={"guild " + g.name + " " + g.id}
              onSelect={() => finish(() => choose(g.id))}
            >
              <ServerIcon />
              {g.name}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading={t("guides")}>
          <CommandItem
            value={"guides welcome " + t("guides") + " " + t("welcome")}
            onSelect={() => link("guides")}
          >
            <BookOpen />
            {t("guides")}
          </CommandItem>
        </CommandGroup>
        <CommandGroup heading={t("commands")}>
          {commands.map((c) => (
            <CommandItem
              key={c.name["en-US"]}
              value={
                "command /" +
                c.name[locale] +
                " " +
                Object.values(c.name).join(" ") +
                " " +
                c.description[locale]
              }
              onSelect={() => link("commands#" + encodeURIComponent(c.name[locale]))}
            >
              <Terminal />/{c.name[locale]}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
