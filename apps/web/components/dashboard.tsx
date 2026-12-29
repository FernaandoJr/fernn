"use client";
import { usePrefetchQuery } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { dashboardOptions } from "@/features/dashboard/queries";
import { resolveLocation, useDashboardNavigation } from "@/features/dashboard/navigation";
import { useDashboard } from "@/features/dashboard/use-dashboard";
import { DashboardStoreProvider } from "@/stores/dashboard";
import { PreferencesProvider } from "@/stores/preferences";
import { useCurrentUser } from "@/features/auth/use-auth";
import { readMessage } from "@/lib/http/errors";
import { SectionContent } from "@/features/dashboard/section-content";
import { useGuildPermissions } from "@/features/dashboard/selectors";
import { useFormatter, useTranslations } from "next-intl";
import { Toaster } from "./ui/sonner";
import { AppSidebar, canShow, type Account } from "./app-sidebar";
import { SiteHeader, type Server } from "./site-header";
import { SidebarInset, SidebarProvider } from "./ui/sidebar";
import { Button } from "./ui/button";
import { Empty } from "./ui/empty";
import { Skeleton } from "./ui/skeleton";
import { Alert, AlertDescription } from "./ui/alert";
import { invite } from "../lib/invite";

type Props = { guilds: Server[]; account: Account; defaultOpen: boolean };
function Prefetch({ actorId, guildId }: { actorId: string; guildId: string }) {
  usePrefetchQuery(dashboardOptions({ actorId, guildId }));
  return null;
}
export function Dashboard({ guilds, account, defaultOpen }: Props) {
  const actor = useCurrentUser(account.id);
  const { valid, id } = resolveLocation(usePathname(), guilds);
  const installed = valid && guilds.some((g) => g.id === id && g.installed);

  return (
    <DashboardStoreProvider key={actor}>
      {typeof window !== "undefined" && installed && <Prefetch actorId={actor} guildId={id} />}
      <PreferencesProvider>
        <SidebarProvider
          defaultOpen={defaultOpen}
          className="[--sidebar-width:18rem]! [--header-height:3.5rem]"
        >
          <Board account={account} guilds={guilds} />
          <Toaster />
        </SidebarProvider>
      </PreferencesProvider>
    </DashboardStoreProvider>
  );
}
function Board({ account, guilds }: Pick<Props, "account" | "guilds">) {
  const { id, section, choose, select, valid } = useDashboardNavigation(guilds);
  const server = valid ? guilds.find((g) => g.id === id) : undefined;
  const t = useTranslations();
  const scope = { actorId: account.id, guildId: id };
  const format = useFormatter();
  const { data, error, busy, loading, refresh, updatedAt } = useDashboard(
    scope,
    !!server?.installed,
  );
  const permissions = useGuildPermissions(scope);
  const admin = valid && !!data && !!permissions;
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
    return <SectionContent key={id} section={section} {...scope} />;
  }
  return (
    <>
      <AppSidebar
        guildId={id}
        variant="inset"
        section={section}
        admin={admin}
        available={valid && !!data && canShow(section, admin)}
        account={account}
        onSelect={select}
      />
      <SidebarInset className="min-w-0">
        <SiteHeader
          guilds={guilds}
          id={id}
          choose={choose}
          title={data ? t(section) : t("panel")}
          loading={loading || busy}
          refresh={server?.installed ? refresh : undefined}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="@container/main flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex min-w-0 flex-col gap-4 py-4 md:gap-6 md:py-6">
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
              {content()}
            </div>
          </div>
        </div>
      </SidebarInset>
    </>
  );
}
