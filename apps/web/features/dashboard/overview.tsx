"use client";
import dynamic from "next/dynamic";
import { SectionCards } from "@/components/section-cards";
import { Player } from "@/components/player";
import { DataTable } from "@/components/data-table";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { previewUrl } from "@/lib/media";
import { useExperience, useProfile, useActivityHistory, useStatistics } from "./selectors";
import { Batches } from "./batches";
import type { Scope } from "./api";

const ChartAreaInteractive = dynamic(
  () => import("@/components/chart-area-interactive").then((m) => m.ChartAreaInteractive),
  {
    ssr: false,
    loading: () => (
      <Card className="h-[274px] min-w-0 px-6" aria-busy="true">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-[160px] w-full" />
      </Card>
    ),
  },
);
type Props = { scope: Scope };
export function Totals({ scope, stats }: { scope: Scope; stats: boolean }) {
  const data = useExperience(scope);
  const activity = useStatistics(scope);
  return data ? <SectionCards data={data} activity={activity} summary={!stats} /> : null;
}
export function Ranking({ scope }: Props) {
  return (
    <Batches source="ranking" scope={scope}>
      {(data, authorize) => <DataTable data={data.ranking} scope={scope} authorize={authorize} />}
    </Batches>
  );
}
export function Profile({ scope }: Props) {
  const data = useProfile(scope);
  if (!data) return null;
  return (
    <Player
      player={data.player}
      card={{
        ...data.card,
        image: data.hasImage ? previewUrl(scope.guildId, "card", data.card.revision) : null,
      }}
    />
  );
}
export function ExperienceChart({ scope }: Props) {
  const history = useActivityHistory(scope);
  return history ? <ChartAreaInteractive values={history} /> : null;
}
export function Traffic({ scope }: Props) {
  const activity = useStatistics(scope);
  return activity ? <ChartAreaInteractive stats="traffic" values={activity} /> : null;
}
export function ServerCharts({ scope }: Props) {
  const activity = useStatistics(scope);
  if (!activity) return null;
  return (
    <>
      <ChartAreaInteractive stats="traffic" values={activity} />
      <ChartAreaInteractive stats="growth" values={activity} />
    </>
  );
}
