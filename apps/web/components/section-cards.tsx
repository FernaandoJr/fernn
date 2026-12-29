import {
  IconUsers,
  IconTrophy,
  IconSparkles,
  IconStar,
  IconMessages,
  IconMicrophone,
  IconUserPlus,
  IconUserMinus,
} from "@tabler/icons-react";
import { useLocale, useTranslations } from "next-intl";
import type { Snapshot } from "@fernn/contract";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function SectionCards({ data, stats = false }: { data: Snapshot; stats?: boolean }) {
  const t = useTranslations(),
    nf = new Intl.NumberFormat(useLocale());
  const { player, admin, server } = data;
  const metrics =
    stats && admin
      ? (["messages", "voiceEntries", "joins", "leaves"] as const).map((key, i) => ({
          title: t(key),
          value: nf.format(admin.activity.reduce((sum, day) => sum + day[key], 0)),
          icon: [IconMessages, IconMicrophone, IconUserPlus, IconUserMinus][i]!,
          detail: t("period"),
        }))
      : [
          {
            title: t("members"),
            value: nf.format(server.members),
            icon: IconUsers,
            detail: server.name,
          },
          {
            title: t("totalXp"),
            value: nf.format(player.total),
            icon: IconSparkles,
            detail: player.name,
          },
          {
            title: t("level"),
            value: nf.format(player.level),
            icon: IconStar,
            detail: nf.format(player.total) + " / " + nf.format(player.next) + " " + t("unit"),
          },
          {
            title: t("position"),
            value: player.place ? "#" + nf.format(player.place) : "—",
            icon: IconTrophy,
            detail: t("ranking"),
          },
        ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 px-4 *:data-[slot=card]:bg-gradient-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs lg:px-6 @xl/main:grid-cols-2 @5xl/main:grid-cols-4 dark:*:data-[slot=card]:bg-card">
      {metrics.map(({ title, value, icon: Icon, detail }) => (
        <Card key={title} className="@container/card min-w-0 gap-4 py-5">
          <CardHeader className="px-4 @[220px]/card:px-6">
            <CardDescription className="col-start-1">{title}</CardDescription>
            <CardTitle className="col-span-full min-w-0 wrap-anywhere text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
              {value}
            </CardTitle>
            <CardAction className="row-span-1 hidden @[200px]/card:block">
              <Badge variant="outline">
                <Icon aria-hidden />
              </Badge>
            </CardAction>
          </CardHeader>
          <CardFooter className="px-4 text-sm text-muted-foreground @[220px]/card:px-6">
            <span className="truncate">{detail}</span>
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}
