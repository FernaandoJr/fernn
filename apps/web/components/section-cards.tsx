import { ChatSquareLineDuotone } from "@icons-d2/react/icons/chat-square-line-duotone";
import { CupLineDuotone } from "@icons-d2/react/icons/cup-line-duotone";
import { MicrophoneLineDuotone } from "@icons-d2/react/icons/microphone-line-duotone";
import { StarLineDuotone } from "@icons-d2/react/icons/star-line-duotone";
import { StarsLineDuotone } from "@icons-d2/react/icons/stars-line-duotone";
import { UserMinusLineDuotone } from "@icons-d2/react/icons/user-minus-line-duotone";
import { UserPlusLineDuotone } from "@icons-d2/react/icons/user-plus-line-duotone";
import { UsersGroupRoundedLineDuotone } from "@icons-d2/react/icons/users-group-rounded-line-duotone";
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
    icon: UsersGroupRoundedLineDuotone,
    value: nf.format(server.members),
    detail: t("asOfNow") + " · " + server.name,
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
          icon: [
            ChatSquareLineDuotone,
            MicrophoneLineDuotone,
            UserPlusLineDuotone,
            UserMinusLineDuotone,
          ][i]!,
          value: current.length ? nf.format(a) : "—",
          detail: comparable
            ? t("compareDates", { dates: label(previous(p), locale) })
            : complete
              ? label(p, locale)
              : t("missingDays", { days: current.length, total: p.end - p.start }),
          difference: comparable ? delta(a, b, locale) : null,
          positive: key === "leaves" ? a < b : a > b,
        };
      })
    : [
        members,
        {
          title: t("totalXp"),
          icon: StarsLineDuotone,
          value: nf.format(player.total),
          detail: player.name,
        },
        {
          title: t("level"),
          icon: StarLineDuotone,
          value: nf.format(player.level),
          detail: nf.format(player.total) + " / " + nf.format(player.next) + " " + t("unit"),
        },
        {
          title: t("position"),
          icon: CupLineDuotone,
          value: player.place ? "#" + nf.format(player.place) : "—",
          detail: t("ranking"),
        },
      ];
  const cards: {
    title: string;
    icon: typeof UsersGroupRoundedLineDuotone;
    value: string;
    detail: string;
    difference?: string | null;
    positive?: boolean;
  }[] = summary && activity ? [members, metrics[0]!, metrics[2]!, metrics[3]!] : metrics;
  return (
    <div className="grid gap-4 px-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((metric) => {
        const { title, icon: Icon, value, detail } = metric;
        return (
          <Card
            key={title}
            className="min-h-[115px] min-w-0 text-sm justify-between gap-1.5 p-4 shadow-none"
          >
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <span className="truncate" title={title}>
                {title}
              </span>
              <Icon className="size-4 shrink-0" />
            </div>
            <p className="text-2xl font-semibold tracking-tight tabular-nums wrap-anywhere">
              {value}
            </p>
            <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              {metric.difference && (
                <span
                  className={
                    metric.positive ? "text-emerald-700 dark:text-emerald-400" : "text-foreground"
                  }
                >
                  {metric.difference}
                </span>
              )}
              <span className="truncate" title={detail}>
                {detail}
              </span>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
