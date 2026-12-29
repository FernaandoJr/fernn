"use client";
import { useState } from "react";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import type { Action, Reply, Snapshot } from "@fernn/contract";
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
async function call(id: string, body: Action): Promise<Reply> {
  try {
    const response = await fetch("/api/dashboard/" + id, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await response.json()) as Reply;
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

type Props = { guilds: Server[]; account: Account; defaultOpen: boolean };
export function Dashboard({ guilds, account, defaultOpen }: Props) {
  const [client] = useState(() => new QueryClient());
  const [id, choose] = useState(guilds[0]?.id ?? "");
  return (
    <QueryClientProvider client={client}>
      <SidebarProvider
        defaultOpen={defaultOpen}
        className="[--sidebar-width:18rem]! [--header-height:3.5rem]"
      >
        <Board key={id} id={id} account={account} guilds={guilds} choose={choose} />
      </SidebarProvider>
    </QueryClientProvider>
  );
}
function Board({
  id,
  account,
  guilds,
  choose,
}: Omit<Props, "defaultOpen"> & { id: string; choose: (id: string) => void }) {
  const server = guilds.find((g) => g.id === id);
  const t = useTranslations(),
    cache = useQueryClient();
  const [section, show] = useState<Section>("overview");
  const [version, reset] = useState(0);
  const key = ["dashboard", id];
  const {
    data: result,
    isFetching,
    refetch,
  } = useQuery<Reply>({
    queryKey: key,
    enabled: !!server?.installed,
    queryFn: () => call(id, { kind: "read" }),
    retry: false,
    staleTime: 30000,
    refetchInterval: 60000,
    gcTime: 0,
  });
  const data = result?.ok ? result.data : undefined;
  const admin = !!data?.admin;
  async function save(request: Action) {
    const next = await call(id, request);
    if (next.ok || next.error === "denied") cache.setQueryData(key, next);
    return next;
  }
  function select(next: Section) {
    show(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function content() {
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
    if (!result)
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
    if (!result.ok || !canShow(section, admin))
      return (
        <Alert variant="destructive" className="mx-4 w-auto lg:mx-6">
          <AlertDescription>
            {t(result.ok ? "denied" : result.error)}
            {result.ok && <Button onClick={() => select("overview")}>{t("overview")}</Button>}
          </AlertDescription>
        </Alert>
      );
    return <SectionContent section={section} version={version} data={result.data} save={save} />;
  }
  return (
    <>
      <AppSidebar
        variant="inset"
        section={section}
        admin={admin}
        available={!!data && canShow(section, admin)}
        account={account}
        onSelect={select}
      />
      <SidebarInset className="min-w-0">
        <SiteHeader
          guilds={guilds}
          id={id}
          choose={choose}
          title={data ? t(section) : t("panel")}
          loading={isFetching}
          refresh={
            server?.installed
              ? () => {
                  void refetch().then(() => reset((v) => v + 1));
                }
              : undefined
          }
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
  version,
  save,
}: {
  data: Snapshot;
  section: Section;
  version: number;
  save: (request: Action) => Promise<Reply>;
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
        {current && <Editor key={section + version} initial={current} data={data} save={save} />}
      </div>
    </section>
  );
}
