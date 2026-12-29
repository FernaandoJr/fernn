"use client";
import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { isSection, type Section } from "./sections";
import type { Server } from "@/components/site-header";
import { useHasUnsavedChanges } from "@/stores/dashboard";

export function dashboardPath(locale: string, id: string, section: Section) {
  return "/" + locale + "/dashboard/" + id + "/" + section;
}
export function resolveLocation(path: string, guilds: Server[]) {
  const [, , root, guild, tab, extra] = path.replace(/\/$/, "").split("/");
  const id = guild ?? guilds[0]?.id ?? "";
  const section = tab && isSection(tab) ? tab : "overview";
  const valid =
    root === "dashboard" &&
    extra === undefined &&
    (!guild || guilds.some((item) => item.id === guild)) &&
    (!tab || isSection(tab));
  return { id, section, valid } as const;
}
export function useDashboardNavigation(guilds: Server[]) {
  const path = usePathname();
  const locale = useLocale();
  const t = useTranslations();
  const { id, section, valid } = resolveLocation(path, guilds);
  const dirty = useHasUnsavedChanges();
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      if (document.documentElement.inert) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (!valid || !id) return;
    const canonical = dashboardPath(locale, id, section);
    if (path !== canonical) window.history.replaceState(null, "", canonical);
    document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
    const frame = window.requestAnimationFrame(() => {
      document.title = t(section) + " · " + t("branding");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [valid, id, section, path, locale, t]);
  function navigate(id: string, section: Section) {
    const next = dashboardPath(locale, id, section);
    if (path === next) return;
    window.history.pushState(null, "", next);
    window.scrollTo({ top: 0, behavior: "instant" });
    document.querySelector("main h1")?.scrollIntoView({ block: "nearest" });
  }
  return {
    id,
    section,
    valid,
    choose: (id: string) => navigate(id, "overview"),
    select: (section: Section) => navigate(id, section),
  };
}
