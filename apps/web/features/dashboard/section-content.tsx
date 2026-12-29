"use client";
import { useTranslations } from "next-intl";
import { ActionRequired } from "./setup";
import { Summary } from "./summary";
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
const ReactionTable = dynamic(
  () => import("@/features/moderation/history").then((m) => m.ReactionTable),
  { loading },
);
const History = dynamic(() => import("@/features/moderation/history").then((m) => m.AuditTable), {
  loading,
});

function ConfigForm({ scope, section }: { scope: Scope; section: Section }) {
  const selected = useSlice(scope, ({ admin, player, server, media, personal }: Snapshot) => {
    const current =
      section === "card" || section === "language"
        ? personal[section]
        : admin && Object.hasOwn(admin.settings, section)
          ? admin.settings[section as keyof typeof admin.settings]
          : undefined;
    if (!current) return;
    return {
      current,
      data: {
        server,
        player,
        media,
        admin: admin && {
          channels: admin.channels,
          privateChannels: admin.privateChannels,
          roles: admin.roles,
          hubs: admin.hubs,
          reactions: admin.reactions,
        },
      },
    };
  });
  const { save } = useDashboardMutation(scope, section);
  return selected ? <Editor initial={selected.current} data={selected.data} save={save} /> : null;
}
function HistorySection({ scope, section }: { scope: Scope; section: "moderation" | "audit" }) {
  const admin = useSlice(scope, (s) => s.admin);
  if (!admin) return null;
  return section === "audit" ? (
    <History scope={scope} />
  ) : (
    <>
      <Moderation scope={scope} tracking={!!admin.moderationTracking} />
      <ModerationHistory scope={scope} admin={admin} />
    </>
  );
}
export const SectionContent = memo(function SectionContent({
  section,
  actorId,
  guildId,
  select,
  refresh,
}: Scope & { refresh?: () => void; section: Section; select: (s: Section) => void }) {
  const t = useTranslations();
  const diagnostic = useSlice({ actorId, guildId }, (s) => s.admin?.diagnostics);
  const scope = { actorId, guildId };
  const overview = section === "overview";
  const stats = section === "statistics";
  return (
    <section
      data-testid="dashboard-section"
      className="flex min-w-0 flex-col gap-4 [&_small]:text-muted-foreground"
    >
      {overview && diagnostic && <ActionRequired info={diagnostic} select={select} />}
      {(overview || stats) && <Totals scope={scope} stats={stats} />}
      <div className="flex min-w-0 flex-col gap-4 md:gap-6">
        {section === "profile" && <Profile scope={scope} />}
        {overview && <Summary scope={scope} select={select} refresh={refresh} />}
        {section === "profile" && <ExperienceChart scope={scope} />}
        {stats && <ServerCharts scope={scope} />}
        {section === "ranking" && <Ranking scope={scope} />}
        {!overview &&
          !stats &&
          section !== "ranking" &&
          section !== "profile" &&
          (section === "audit" || section === "moderation" ? (
            <HistorySection scope={scope} section={section} />
          ) : (
            <>
              {section === "language" && diagnostic && (
                <p className="text-sm text-muted-foreground">
                  {t("checkLanguage")} · {diagnostic.language ?? t("checkAuto")} ·{" "}
                  {t("setupLanguage")}
                </p>
              )}
              <ConfigForm key={section} scope={scope} section={section} />
              {section === "reaction" && <ReactionTable scope={scope} />}
              {(section === "logs" || section === "events") && <History scope={scope} />}
            </>
          ))}
      </div>
    </section>
  );
});
