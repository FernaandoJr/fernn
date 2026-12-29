"use client";
import auditLabels from "../lib/audit-labels.json";
import { previewUrl } from "../lib/media";
import { Player } from "./player";
import { Button } from "./ui/button";
import { Choice } from "./choice";
import { Empty } from "./ui/empty";
import { Item, ItemGroup } from "./ui/item";
import { Skeleton } from "./ui/skeleton";
import { Spinner } from "./ui/spinner";
import { Alert, AlertDescription } from "./ui/alert";
import { Card } from "./ui/card";

import { Badge } from "./ui/badge";
import { useState } from "react";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  LayoutDashboard,
  Trophy,
  RefreshCw,
  AudioLines,
  UserRound,
  ChartNoAxesCombined,
  ShieldCheck,
  ScrollText,
  Hand,
  LogOut,
  Tags,
  SmilePlus,
  ShieldAlert,
  Globe2,
  Sparkles,
  Palette,
  History,
  LockKeyhole,
  Radio,
} from "lucide-react";
import dynamic from "next/dynamic";
import type { Action, Reply, Snapshot } from "@fernn/contract";
import { sample } from "../lib/demo";
import { Login } from "./navigation";
import { invite } from "../lib/invite";
import { Moderation } from "./moderation";
import { Editor } from "./editor";

const Chart = dynamic(() => import("./chart"), {
  ssr: false,
  loading: () => (
    <Card className="min-w-0 gap-2 p-4 board:p-6" aria-busy="true">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-[235px]" />
    </Card>
  ),
});
const personal = {
  overview: LayoutDashboard,
  profile: UserRound,
  ranking: Trophy,
  card: Palette,
  language: Globe2,
};
const management = {
  statistics: ChartNoAxesCombined,
  welcome: Hand,
  farewell: LogOut,
  levels: Sparkles,
  roles: Tags,
  reaction: SmilePlus,
  voice: AudioLines,
  protection: ShieldCheck,
  raid: ShieldAlert,
  logs: LockKeyhole,
  moderation: History,
  events: Radio,
  audit: ScrollText,
};
type Section = keyof typeof personal | keyof typeof management;
type Server = { name: string; id: string; installed: boolean };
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
export function Dashboard({ guilds }: { guilds?: Server[] }) {
  const [client] = useState(() => new QueryClient());
  const [id, choose] = useState(guilds ? (guilds[0]?.id ?? "") : "demo");
  const t = useTranslations();
  const server = guilds?.find((g) => g.id === id);
  return (
    <QueryClientProvider client={client}>
      <main className="mx-auto min-h-svh w-11/12 max-w-295 pt-4 pb-20 board:pt-8">
        <Card className="mb-6 flex-row items-center justify-between gap-3 border-0 p-3 text-muted-foreground board:px-5 board:py-4">
          {guilds ? (
            <>
              {guilds.length > 0 && (
                <Choice compact label={t("server")} value={id} onChange={choose} options={guilds} />
              )}
              <Login logout />
            </>
          ) : (
            <p>
              <Badge variant="secondary">{t("demo")}</Badge>　{t("demoText")}
            </p>
          )}
        </Card>
        {!id ? (
          <Empty>{t("noServer")}</Empty>
        ) : server && !server.installed ? (
          <Button asChild size="lg">
            <a href={invite + "&guild_id=" + id}>{t("invite")}</a>
          </Button>
        ) : (
          <Board key={id} id={id} />
        )}
      </main>
    </QueryClientProvider>
  );
}
function Board({ id }: { id: string }) {
  const t = useTranslations(),
    locale = useLocale(),
    cache = useQueryClient();
  const [version, reset] = useState(0);
  const [section, show] = useState<Section>("overview");
  const demo = id === "demo";
  const key = ["dashboard", id];
  const {
    data: result,
    isFetching,
    refetch,
  } = useQuery<Reply>({
    queryKey: key,
    initialData: demo ? () => ({ ok: true as const, data: sample() }) : undefined,
    queryFn: () =>
      demo ? Promise.resolve({ ok: true, data: sample() }) : call(id, { kind: "read" }),
    retry: false,
    refetchOnWindowFocus: !demo,
    staleTime: 30000,
    refetchInterval: demo ? false : 60000,
    gcTime: 0,
  });
  const refresh = (
    <Button
      variant="ghost"
      size="icon"
      className="shrink-0 rounded-full bg-white/5"
      aria-label={t("refresh")}
      disabled={isFetching}
      onClick={() => {
        void refetch().then(() => reset((v) => v + 1));
      }}
    >
      <RefreshCw size={18} />
    </Button>
  );
  if (!result?.ok)
    return (
      <Alert role="status">
        <AlertDescription className="flex items-center gap-3">
          {!result && <Spinner />}
          {result ? t(result.error) : t("loading")} {refresh}
        </AlertDescription>
      </Alert>
    );
  const data = result.data,
    { player, admin } = data;
  if (!admin && section in management)
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {t("denied")} <Button onClick={() => show("overview")}>{t("overview")}</Button>
        </AlertDescription>
      </Alert>
    );
  const menus = admin ? { ...personal, ...management } : personal;
  async function save(request: Action) {
    const next = demo ? simulate(data, request) : await call(id, request);
    if (next.ok || next.error === "denied") cache.setQueryData(key, next);
    return next;
  }
  const nf = new Intl.NumberFormat(locale);
  const current =
    section === "card" || section === "language"
      ? data.personal[section]
      : admin && section in admin.settings
        ? admin.settings[section as keyof typeof admin.settings]
        : undefined;
  const labels: Record<string, string> = auditLabels[locale as keyof typeof auditLabels];
  const table =
    section === "audit" ? admin?.audit : section === "moderation" ? admin?.cases : undefined;
  const rank = (
    <Card className="min-w-0 gap-3 p-4 wrap-anywhere board:p-6">
      <h3 className="text-2xl font-semibold tracking-tight">{t("ranking")}</h3>
      {!data.ranking.length && <Empty>{t("empty")}</Empty>}
      <ItemGroup className="divide-y divide-border">
        {data.ranking.map((row) => (
          <Item
            role="listitem"
            className="gap-3 rounded-none px-0 py-3 text-sm board:text-base"
            key={row.id}
          >
            <Badge variant="secondary">#{row.place}</Badge>
            <b>{row.name}</b>
            <span className="ml-auto text-primary">
              {nf.format(row.total)} {t("unit")}
            </span>
          </Item>
        ))}
      </ItemGroup>
    </Card>
  );
  return (
    <div className="grid grid-cols-1 gap-5 board:grid-cols-[14.75rem_minmax(0,1fr)] board:gap-9">
      <aside className="flex gap-1 overflow-x-auto pb-2 board:flex-col">
        {Object.entries(menus).map(([name, Icon]) => (
          <Button
            variant="ghost"
            className="h-auto justify-start gap-3 rounded-xl px-3 py-2.5 text-left text-[0.9375rem] font-normal text-muted-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground"
            key={name}
            aria-pressed={section === name}
            onClick={() => show(name as Section)}
          >
            <Icon size={18} />
            {t(name)}
          </Button>
        ))}
      </aside>
      <section
        data-testid="dashboard-section"
        className="flex min-w-0 flex-col gap-5 [&_small]:text-muted-foreground board:[&_small]:text-[0.9375rem]"
      >
        <div className="flex items-center justify-between gap-3 wrap-anywhere">
          <div>
            <small>{data.server.name}</small>
            <h1 className="text-3xl font-semibold tracking-tight board:text-[2.375rem] board:leading-tight">
              {t(section)}
            </h1>
          </div>
          {refresh}
        </div>
        {section === "overview" && (
          <div className="grid grid-cols-3 gap-2 board:gap-4">
            {[
              [t("members"), nf.format(data.server.members)],
              [t("level"), player.level],
              [t("position"), player.place ? "#" + player.place : "—"],
            ].map(([name, value]) => (
              <Card className="min-w-0 gap-2 p-3 wrap-anywhere board:p-6" key={name}>
                <small>{name}</small>
                <h3 className="text-xl font-semibold tracking-tight board:text-3xl">{value}</h3>
              </Card>
            ))}
          </div>
        )}
        {(section === "overview" || section === "profile") && (
          <>
            <Player
              player={player}
              card={{
                ...data.personal.card,
                image:
                  data.media?.card && !demo
                    ? previewUrl(id, "card", data.personal.card.revision)
                    : null,
              }}
            />
            <Chart values={data.history} />
          </>
        )}
        {section === "statistics" && admin && (
          <>
            <p className="text-muted-foreground">{t("period")}</p>
            <div className="grid grid-cols-2 gap-2 board:gap-4 lg:grid-cols-4">
              {(["messages", "voiceEntries", "joins", "leaves"] as const).map((key) => (
                <Card className="min-w-0 gap-2 p-3 wrap-anywhere board:p-6" key={key}>
                  <small>{t(key)}</small>
                  <h3 className="text-xl font-semibold tracking-tight board:text-3xl">
                    {nf.format(admin.activity.reduce((n, d) => n + d[key], 0))}
                  </h3>
                </Card>
              ))}
            </div>
            <Chart stats="traffic" values={admin.activity} />
            <Chart stats="growth" values={admin.activity} />
          </>
        )}
        {(section === "ranking" || section === "overview") && rank}
        {section === "moderation" && admin && <Moderation save={save} demo={demo} />}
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
        {current && (
          <Editor key={section + version} initial={current} data={data} save={save} demo={demo} />
        )}
      </section>
    </div>
  );
}
function simulate(data: Snapshot, request: Action): Reply {
  const copy = structuredClone(data);
  if (request.kind === "moderate")
    copy.admin?.cases.unshift({
      action: request.operation,
      targetId: request.target,
      createdAt: new Date().toISOString(),
    });
  else if (request.kind === "language" || request.kind === "card")
    Object.assign(copy.personal, { [request.kind]: request });
  else if (copy.admin && request.kind !== "read")
    Object.assign(copy.admin.settings, { [request.kind]: request });
  return { ok: true, data: copy };
}
