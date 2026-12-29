import {
  Users,
  Trophy,
  Sparkles,
  Star,
  MessageSquare,
  Mic,
  UserPlus,
  UserMinus,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Snapshot, DailyActivity } from "@fernn/contract";
import { Card } from "./ui/card";
import { usePeriod } from "@/features/dashboard/use-period";
import { delta, inPeriod, label, previous } from "@/features/dashboard/period";
export function SectionCards({
  data,
  activity,
  summary = false,
}: {
  data: Pick<Snapshot, "player" | "server">;
  activity?: DailyActivity[] | undefined;
  summary?: boolean;
}) {
  const t = useTranslations(),
    locale = useLocale(),
    nf = new Intl.NumberFormat(locale);
  const { player, server } = data,
    p = usePeriod();
  const members = {
    title: t("members"),
    icon: Users,
    value: nf.format(server.members),
    detail: "",
  };
  const metrics = activity
    ? (["messages", "voiceEntries", "joins", "leaves"] as const).map((key, i) => {
        const current = inPeriod(activity, p),
          prev = inPeriod(activity, previous(p)),
          total = (rows: DailyActivity[]) => rows.reduce((sum, d) => sum + d[key], 0);
        const a = total(current),
          b = total(prev);
        const complete = current.length === p.end - p.start,
          comparable = complete && prev.length === current.length;
        return {
          title: t(key),
          icon: [MessageSquare, Mic, UserPlus, UserMinus][i]!,
          value: current.length ? nf.format(a) : "—",
          detail: comparable
            ? t("compareDates", { dates: label(previous(p), locale) })
            : complete
              ? ""
              : t("missingDays", { days: current.length, total: p.end - p.start }),
          difference: comparable ? delta(a, b, locale) : null,
          positive: key === "leaves" ? a < b : a > b,
        };
      })
    : [
        members,
        {
          title: t("totalXp"),
          icon: Sparkles,
          value: nf.format(player.total),
          detail: t("allTime"),
        },
        {
          title: t("level"),
          icon: Star,
          value: nf.format(player.level),
          detail: "",
        },
        {
          title: t("position"),
          icon: Trophy,
          value: player.place ? "#" + nf.format(player.place) : "—",
          detail: "",
        },
      ];
  const cards: {
    title: string;
    icon: typeof Users;
    value: string;
    detail: string;
    difference?: string | null;
    positive?: boolean;
  }[] = summary && activity ? [members, metrics[0]!, metrics[2]!, metrics[3]!] : metrics;
  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 sm:gap-4 @3xl/main:grid-cols-4">
      {cards.map((metric) => {
        const { title, icon: Icon, value, detail } = metric;
        return (
          <Card
            key={title}
            className="min-w-0 justify-start gap-1 p-3 text-sm shadow-none md:gap-2 md:p-4"
          >
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <span className="min-w-0 wrap-anywhere">
                <span>{title}</span>
                {metric === members && <span className="text-xs"> · {t("asOfNow")}</span>}
              </span>
              <Icon aria-hidden className="hidden size-4 shrink-0 sm:block" />
            </div>
            <p className="text-2xl font-semibold tracking-tight tabular-nums wrap-anywhere md:text-[2rem] md:leading-10">
              {value}
            </p>
            {detail && (
              <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground">
                {metric.difference && (
                  <span
                    className={metric.positive ? "font-medium text-(--success)" : "text-foreground"}
                  >
                    {metric.difference}
                  </span>
                )}
                <span className="wrap-anywhere">{detail}</span>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
