"use client";
import { useDashboardNavigation } from "@/features/dashboard/navigation";
import { useDashboard, useDashboardMutation } from "@/features/dashboard/use-dashboard";
import { DashboardStoreProvider } from "@/stores/dashboard";
import { PreferencesProvider } from "@/stores/preferences";
import { useSessionGuard } from "@/features/auth/use-auth";
import { asFailure } from "@/lib/http/errors";
import type { WriteAction } from "@/features/dashboard/api";
import { useLocale, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import type { Reply, Snapshot } from "@fernn/contract";
import { AppSidebar, canShow, type Section, type Account } from "./app-sidebar";
import { SiteHeader, type Server } from "./site-header";
import { SidebarInset, SidebarProvider } from "./ui/sidebar";
import { SectionCards } from "./section-cards";
import { DataTable } from "./data-table";
import { Button } from "./ui/button";
import { Empty } from "./ui/empty";
import { Item, ItemGroup } from "./ui/item";
import { Skeleton } from "./ui/skeleton";
import { Alert, AlertDescription } from "./ui/alert";
import { Card } from "./ui/card";
import { Player } from "./player";
import { Editor } from "./editor";
import { Moderation } from "./moderation";
import auditLabels from "../lib/audit-labels.json";
import { previewUrl } from "../lib/media";
import { invite } from "../lib/invite";

const ChartAreaInteractive = dynamic(
  () => import("./chart-area-interactive").then((m) => m.ChartAreaInteractive),
  {
    ssr: false,
    loading: () => (
      <Card className="h-[374px] min-w-0 px-6" aria-busy="true">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-[250px] w-full" />
      </Card>
    ),
  },
);
type Props = { guilds: Server[]; account: Account; defaultOpen: boolean };
export function Dashboard({ guilds, account, defaultOpen }: Props) {
  useSessionGuard();

  return (
    <DashboardStoreProvider key={account.id}>
      <PreferencesProvider>
        <SidebarProvider
          defaultOpen={defaultOpen}
          className="[--sidebar-width:18rem]! [--header-height:3.5rem]"
        >
          <Board account={account} guilds={guilds} />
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
  const { data, error, busy, loading, refresh } = useDashboard(scope, !!server?.installed);
  const { save } = useDashboardMutation(scope);
  const admin = valid && !!data?.admin;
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
            {t(data ? "denied" : asFailure(error))}
            {data && <Button onClick={() => select("overview")}>{t("overview")}</Button>}
          </AlertDescription>
        </Alert>
      );
    return <SectionContent key={id} section={section} data={data} save={save} />;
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
            <div className="flex min-w-0 flex-col gap-4 py-4 md:gap-6 md:py-6">{content()}</div>
          </div>
        </div>
      </SidebarInset>
    </>
  );
}
function SectionContent({
  data,
  section,
  save,
}: {
  data: Snapshot;
  section: Section;
  save: (request: WriteAction) => Promise<Reply>;
}) {
  const t = useTranslations(),
    locale = useLocale();
  const {
    admin,
    player,
    server: { id },
  } = data;

  const current =
    section === "card" || section === "language"
      ? data.personal[section]
      : admin && section in admin.settings
        ? admin.settings[section as keyof typeof admin.settings]
        : undefined;
  const labels: Record<string, string> = auditLabels[locale as keyof typeof auditLabels];
  const table =
    section === "audit" ? admin?.audit : section === "moderation" ? admin?.cases : undefined;

  return (
    <section
      data-testid="dashboard-section"
      className="flex min-w-0 flex-col gap-4 md:gap-6 [&_small]:text-muted-foreground"
    >
      {section === "overview" && <SectionCards data={data} />}
      {section === "statistics" && admin && <SectionCards data={data} stats />}
      <div className="flex min-w-0 flex-col gap-4 px-4 md:gap-6 lg:px-6">
        {section === "profile" && (
          <Player
            player={player}
            card={{
              ...data.personal.card,
              image: data.media?.card ? previewUrl(id, "card", data.personal.card.revision) : null,
            }}
          />
        )}
        {(section === "overview" || section === "profile") && (
          <ChartAreaInteractive values={data.history} />
        )}
        {section === "statistics" && admin && (
          <>
            <ChartAreaInteractive stats="traffic" values={admin.activity} />
            <ChartAreaInteractive stats="growth" values={admin.activity} />
          </>
        )}
        {(section === "overview" || section === "ranking") && <DataTable data={data.ranking} />}
        {section === "moderation" && admin && <Moderation save={save} />}
        {table && (
          <Card className="min-w-0 gap-3 p-4 wrap-anywhere board:p-6">
            {!table.length && <Empty>{t("empty")}</Empty>}
            <ItemGroup className="divide-y divide-border">
              {table.map((row, i) => (
                <Item
                  role="listitem"
                  className="gap-3 rounded-none px-0 py-3 text-sm board:text-base"
                  key={i}
                >
                  <b>{labels[row.action] ?? row.action}</b>
                  {row.actorId && (
                    <small>
                      {t("actor")} · {row.actorId}
                    </small>
                  )}
                  {row.targetId && (
                    <small>
                      {t("subject")} · {row.targetId}
                    </small>
                  )}
                  <span className="ml-auto text-primary">
                    {new Date(row.createdAt).toLocaleString(locale)}
                  </span>
                </Item>
              ))}
            </ItemGroup>
          </Card>
        )}
        {current && <Editor key={section} initial={current} data={data} save={save} />}
      </div>
    </section>
  );
}
