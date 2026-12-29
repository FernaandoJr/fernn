"use client";
import { memo } from "react";
import dynamic from "next/dynamic";
import { useSlice } from "./selectors";
import type { Section } from "./sections";
import type { Scope } from "./api";
import type { Snapshot } from "@fernn/contract";
import { useDashboardMutation } from "./use-dashboard";
import { Totals, Ranking, Profile, ExperienceChart, ServerCharts } from "./overview";
import { Skeleton } from "@/components/ui/skeleton";

const loading = () => <Skeleton className="h-60 w-full" aria-busy="true" />;
const Editor = dynamic(() => import("@/components/editor").then((m) => m.Editor), { loading });
const Moderation = dynamic(() => import("@/components/moderation").then((m) => m.Moderation), {
  loading,
});
const ModerationHistory = dynamic(
  () => import("@/features/moderation/history").then((m) => m.ModerationHistory),
  { loading },
);
const History = dynamic(() => import("@/features/moderation/history").then((m) => m.History), {
  loading,
});

const configuration = ({ admin, media, personal, player, server }: Snapshot) => ({
  media,
  personal,
  player,
  server,
  admin: admin && {
    channels: admin.channels,
    privateChannels: admin.privateChannels,
    roles: admin.roles,
    hubs: admin.hubs,
    reactions: admin.reactions,
    settings: admin.settings,
  },
});
function Configuration({ scope, section }: { scope: Scope; section: Section }) {
  const data = useSlice(scope, configuration);
  const history = useSlice(scope, (snapshot) =>
    section === "moderation" || section === "audit" ? snapshot.admin : undefined,
  );
  const { save } = useDashboardMutation(scope, section);
  if (!data) return null;
  const admin = data.admin;
  if (section === "moderation" && history)
    return (
      <>
        <Moderation scope={scope} tracking={!!history.moderationTracking} />
        <ModerationHistory scope={scope} admin={history} />
      </>
    );
  if (section === "audit" && history) return <History rows={history.audit} />;
  const current =
    section === "card" || section === "language"
      ? data.personal[section]
      : admin && Object.hasOwn(admin.settings, section)
        ? admin.settings[section as keyof typeof admin.settings]
        : undefined;
  return current ? <Editor key={section} initial={current} data={data} save={save} /> : null;
}
export const SectionContent = memo(function SectionContent({
  section,
  actorId,
  guildId,
}: Scope & { section: Section }) {
  const scope = { actorId, guildId };
  const overview = section === "overview";
  const stats = section === "statistics";
  return (
    <section
      data-testid="dashboard-section"
      className="flex min-w-0 flex-col gap-4 md:gap-6 [&_small]:text-muted-foreground"
    >
      {(overview || stats) && <Totals scope={scope} stats={stats} />}
      <div className="flex min-w-0 flex-col gap-4 px-4 md:gap-6 lg:px-6">
        {section === "profile" && <Profile scope={scope} />}
        {(overview || section === "profile") && <ExperienceChart scope={scope} />}
        {stats && <ServerCharts scope={scope} />}
        {(overview || section === "ranking") && <Ranking scope={scope} />}
        {!overview && !stats && section !== "ranking" && section !== "profile" && (
          <Configuration scope={scope} section={section} />
        )}
      </div>
    </section>
  );
});
