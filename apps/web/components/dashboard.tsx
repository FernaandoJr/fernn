"use client";
import { usePrefetchQuery } from "@tanstack/react-query";
import { dashboardOptions } from "@/features/dashboard/queries";
import { useCurrentGuild, useDashboardNavigation } from "@/features/dashboard/navigation";
import { useDashboard } from "@/features/dashboard/use-dashboard";
import { DashboardStoreProvider, useDashboardStore } from "@/stores/dashboard";
import { PreferencesProvider } from "@/stores/preferences";
import { useCurrentUser } from "@/features/auth/use-auth";
import { readMessage } from "@/lib/http/errors";
import { SectionContent } from "@/features/dashboard/section-content";
import { useGuildPermissions } from "@/features/dashboard/selectors";
import { useFormatter, useTranslations } from "next-intl";
import { PanelTheme } from "@/features/dashboard/theme";
import { Notifications } from "@/features/dashboard/notifications";
import { PeriodPicker } from "@/features/dashboard/period-picker";
import { AppSidebar } from "./app-sidebar";
import { canShow } from "@/features/dashboard/sections";
import type { Account } from "./nav-user";
import dynamic from "next/dynamic";
import { RefreshLineDuotone } from "@icons-d2/react/icons/refresh-line-duotone";
import { usePalette } from "@/features/dashboard/use-palette";
const Palette = dynamic(() => import("@/features/dashboard/palette"));
import { SiteHeader } from "./site-header";
import type { Server } from "./server-picker";
import { SidebarInset, SidebarProvider } from "./ui/sidebar";
import { Button } from "./ui/button";
import { Empty } from "./ui/empty";
import { Skeleton } from "./ui/skeleton";
import { Alert, AlertDescription } from "./ui/alert";
import { invite } from "../lib/invite";

type Props = {
  guilds: Server[];
  account: Account;
  defaultOpen: boolean | undefined;
  initialNight: boolean;
};
function Prefetch({ actorId, guildId }: { actorId: string; guildId: string }) {
  usePrefetchQuery(dashboardOptions({ actorId, guildId }));
  return null;
}
export function Dashboard({ guilds, account, defaultOpen, initialNight }: Props) {
  const actor = useCurrentUser(account.id);
  const route = useCurrentGuild(guilds);

  return (
    <DashboardStoreProvider key={actor}>
      {typeof window !== "undefined" && route.server?.installed && (
        <Prefetch actorId={actor} guildId={route.id} />
      )}
      <PreferencesProvider>
        <PanelTheme initial={initialNight}>
          <SidebarProvider defaultOpen={defaultOpen} className="[--header-height:3rem]">
            <Board account={account} guilds={guilds} route={route} />
          </SidebarProvider>
        </PanelTheme>
      </PreferencesProvider>
    </DashboardStoreProvider>
  );
}
function Board({
  account,
  guilds,
  route,
}: Pick<Props, "account" | "guilds"> & { route: ReturnType<typeof useCurrentGuild> }) {
  const { id, section, choose, select, valid } = useDashboardNavigation(route, account.id);
  const { server } = route;
  const t = useTranslations();
  const scope = { actorId: account.id, guildId: id };
  const format = useFormatter();
  const { data, error, busy, loading, refresh, updatedAt } = useDashboard(
    scope,
    !!server?.installed,
  );
  const permissions = useGuildPermissions(scope);
  const admin = valid && !!data && !!permissions;
  const available = valid && !!data && canShow(section, admin);
  const store = useDashboardStore();
  const { search, setSearch, recent, clearRecent } = usePalette(section, available, id);
  function content() {
    if (!valid)
      return (
        <Alert variant="destructive" className="mx-4 w-auto lg:mx-6">
          <AlertDescription>
            {t("denied")}
            {guilds[0] && <Button onClick={() => choose(guilds[0]!.id)}>{t("overview")}</Button>}
          </AlertDescription>
        </Alert>
      );
    if (!server) return <Empty>{t("noServer")}</Empty>;
    if (!server.installed)
      return (
        <Empty>
          <h2 className="text-2xl font-semibold wrap-anywhere">{server.name}</h2>
          <Button asChild>
            <a href={invite + "&guild_id=" + id}>{t("invite")}</a>
          </Button>
        </Empty>
      );
    if (!data && !error)
      return (
        <div role="status" className="grid gap-4 px-4 lg:px-6">
          <span className="sr-only">{t("loading")}</span>
          <div className="grid grid-cols-2 gap-4 @5xl/main:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
          <Skeleton className="h-[374px]" />
        </div>
      );
    if (!data || !canShow(section, admin))
      return (
        <Alert variant="destructive" className="mx-4 w-auto lg:mx-6">
          <AlertDescription>
            {t(data ? "denied" : readMessage(error))}
            {data && <Button onClick={() => select("overview")}>{t("overview")}</Button>}
          </AlertDescription>
        </Alert>
      );
    return (
      <SectionContent
        refresh={busy || loading ? undefined : refresh}
        select={select}
        key={id}
        section={section}
        {...scope}
      />
    );
  }
  return (
    <>
      <AppSidebar
        guildId={id}
        guilds={guilds}
        choose={choose}
        onSearch={() => setSearch(true)}
        section={section}
        admin={admin}
        available={available}
        onSelect={select}
      />
      {search && (
        <Palette
          showGuide={() => {
            store.getState().showGuide(id, true);
            select("overview");
            requestAnimationFrame(() =>
              document.getElementById("setup-guide")?.scrollIntoView({ block: "center" }),
            );
          }}
          admin={admin}
          available={available}
          recent={recent}
          clearRecent={clearRecent}
          select={select}
          choose={choose}
          guilds={guilds}
          close={() => setSearch(false)}
          {...(server?.installed ? { refresh } : {})}
        />
      )}
      <SidebarInset className="min-w-0 md:border md:border-border md:shadow-none! md:[corner-shape:squircle] md:peer-data-[variant=inset]:supports-[corner-shape:squircle]:rounded-[24px]">
        <SiteHeader
          notices={
            admin &&
            data?.admin?.inbox && (
              <Notifications
                key={id}
                server={data.server.name}
                scope={scope}
                select={select}
                mail={data.admin.inbox}
              />
            )
          }
          user={account}
          onSelect={select}
          available={available}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="@container/main flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex min-w-0 flex-col gap-4 py-4">
              <div className="flex h-8 items-center gap-2 px-4">
                <h1
                  tabIndex={-1}
                  className="mr-auto min-w-0 truncate text-lg font-semibold tracking-tight outline-none"
                >
                  {data ? t(section) : t("panel")}
                </h1>
                {available &&
                  data &&
                  (section === "overview" || section === "statistics" || section === "profile") && (
                    <PeriodPicker
                      key={id}
                      scope={scope}
                      values={
                        section === "profile"
                          ? data.history
                          : (data.admin?.activity ?? data.history)
                      }
                      server={section !== "profile" && !!data.admin}
                    />
                  )}
                {server?.installed && (
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={t("refresh")}
                    disabled={loading || busy}
                    onClick={refresh}
                  >
                    <RefreshLineDuotone
                      className={loading || busy ? "motion-safe:animate-spin" : undefined}
                    />
                  </Button>
                )}
              </div>
              {data && error && (
                <Alert variant="destructive" className="mx-4 w-auto lg:mx-6">
                  <AlertDescription>
                    {t(readMessage(error))} ·{" "}
                    {t("lastSync", {
                      time: format.dateTime(new Date(updatedAt), { timeStyle: "medium" }),
                    })}
                  </AlertDescription>
                </Alert>
              )}
              {available && ["overview", "statistics", "ranking"].includes(section) && (
                <nav
                  aria-label={t("panel")}
                  className="mx-4 mb-2 flex h-8 w-fit max-w-[calc(100%-2rem)] gap-0.5 rounded-lg bg-muted p-[3px]"
                >
                  {(["overview", "statistics", "ranking"] as const)
                    .filter((k) => canShow(k, admin))
                    .map((k) => (
                      <Button
                        key={k}
                        size="sm"
                        variant="ghost"
                        aria-current={section === k ? "page" : undefined}
                        onClick={() => select(k)}
                        className="h-full min-w-0 rounded-md px-2 text-sm font-normal text-muted-foreground aria-[current=page]:bg-background aria-[current=page]:text-foreground aria-[current=page]:shadow-sm max-sm:px-1 max-sm:text-xs dark:aria-[current=page]:bg-card"
                      >
                        {t(k)}
                      </Button>
                    ))}
                </nav>
              )}
              {content()}
            </div>
          </div>
        </div>
      </SidebarInset>
    </>
  );
}
