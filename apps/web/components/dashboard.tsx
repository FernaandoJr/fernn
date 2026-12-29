"use client";
import auditLabels from "../lib/audit-labels.json";
import { Player } from "./player";
import { Button } from "./ui/button";
import { NativeSelect } from "./ui/native-select";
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
import "./dashboard.css";
const Chart = dynamic(() => import("./chart"), {
  ssr: false,
  loading: () => (
    <div className="box chart" aria-busy="true">
      <h3 aria-hidden="true">&nbsp;</h3>
      <div style={{ height: 235 }} />
    </div>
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
      <main className="wrap dashboard">
        <div className="row heading">
          {guilds ? (
            <>
              <NativeSelect
                aria-label={t("server")}
                value={id}
                onChange={(e) => choose(e.target.value)}
              >
                {guilds.map((g) => (
                  <option value={g.id} key={g.id}>
                    {g.name}
                  </option>
                ))}
              </NativeSelect>
              <Login logout />
            </>
          ) : (
            <p>
              <b>{t("demo")}</b>　{t("demoText")}
            </p>
          )}
        </div>
        {!id ? (
          <p>{t("noServer")}</p>
        ) : server && !server.installed ? (
          <a href={invite + "&guild_id=" + id} className="btn primary">
            {t("invite")}
          </a>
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
      className="refresh"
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
      <p role="status">
        {result ? t(result.error) : t("loading")} {refresh}
      </p>
    );
  const data = result.data,
    { player, admin } = data;
  if (!admin && section in management)
    return (
      <p role="alert">
        {t("denied")} <Button onClick={() => show("overview")}>{t("overview")}</Button>
      </p>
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
    <div className="box">
      <h3>{t("ranking")}</h3>
      {!data.ranking.length && <p>{t("empty")}</p>}
      {data.ranking.map((row) => (
        <div className="line" key={row.id}>
          <Badge variant="secondary">#{row.place}</Badge>
          <b>{row.name}</b>
          <span>
            {nf.format(row.total)} {t("unit")}
          </span>
        </div>
      ))}
    </div>
  );
  return (
    <div className="board">
      <aside>
        {Object.entries(menus).map(([name, Icon]) => (
          <Button
            variant="ghost"
            key={name}
            aria-pressed={section === name}
            onClick={() => show(name as Section)}
          >
            <Icon size={18} />
            {t(name)}
          </Button>
        ))}
      </aside>
      <section className="work">
        <div className="row">
          <div>
            <small>{data.server.name}</small>
            <h1>{t(section)}</h1>
          </div>
          {refresh}
        </div>
        {section === "overview" && (
          <div className="metrics">
            {[
              [t("members"), nf.format(data.server.members)],
              [t("level"), player.level],
              [t("position"), player.place ? "#" + player.place : "—"],
            ].map(([name, value]) => (
              <Card className="box" key={name}>
                <small>{name}</small>
                <h3>{value}</h3>
              </Card>
            ))}
          </div>
        )}
        {(section === "overview" || section === "profile") && (
          <>
            <Player player={player} card={data.personal.card} />
            <Chart values={data.history} />
          </>
        )}
        {section === "statistics" && admin && (
          <>
            <p>{t("period")}</p>
            <div className="metrics stats">
              {(["messages", "voiceEntries", "joins", "leaves"] as const).map((key) => (
                <Card className="box" key={key}>
                  <small>{t(key)}</small>
                  <h3>{nf.format(admin.activity.reduce((n, d) => n + d[key], 0))}</h3>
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
          <div className="box">
            {!table.length && t("empty")}
            {table.map((row, i) => (
              <div className="line" key={i}>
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
                <span>{new Date(row.createdAt).toLocaleString(locale)}</span>
              </div>
            ))}
          </div>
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
