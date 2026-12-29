"use client";
import type { Snapshot } from "@fernn/contract";
import { useLocale, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { Badge } from "./ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { RecordTable } from "./record-table";
import type { Scope } from "@/features/dashboard/api";
const PersonalDetail = dynamic(() => import("@/features/dashboard/personal-detail"));
export function DataTable({
  data,
  scope,
  authorize,
}: {
  data: Snapshot["ranking"];
  scope?: Scope;
  authorize?: () => Promise<boolean>;
}) {
  const t = useTranslations(),
    locale = useLocale();
  return (
    <RecordTable
      title={t("ranking")}
      authorize={authorize}
      headers={[t("memberName"), t("position"), t("level"), t("unit")]}
      filter={2}
      items={data.map((r) => ({
        id: r.id,
        values: [r.name, r.place, r.level ?? "—", r.total],
        cells: [
          <span key="name" className="flex min-w-0 items-center gap-2">
            <Avatar className="size-6">
              <AvatarImage src={r.avatar} alt="" />
              <AvatarFallback className="text-xs">{r.name.slice(0, 2)}</AvatarFallback>
            </Avatar>
            <span className="truncate font-medium" title={r.name}>
              {r.name}
            </span>
          </span>,
          <Badge key="place" variant="outline">
            #{r.place}
          </Badge>,
          r.level,
          r.total.toLocaleString(locale),
        ],
        detail: () => (
          <>
            <Avatar className="size-16">
              <AvatarImage src={r.avatar} alt={r.name} />
              <AvatarFallback>{r.name.slice(0, 2)}</AvatarFallback>
            </Avatar>
            {scope && r.id === scope.actorId ? (
              <PersonalDetail scope={scope} />
            ) : (
              <p className="text-xs text-muted-foreground">{t("detailsSelf")}</p>
            )}
          </>
        ),
      }))}
    />
  );
}
