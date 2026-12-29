import type { CaseEntry, Snapshot } from "@fernn/contract";
import { useLocale, useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Item, ItemGroup } from "@/components/ui/item";
import auditLabels from "@/lib/audit-labels.json";
import { CaseStatus, useModerationHistory } from "./operations";
import type { Scope } from "@/features/dashboard/api";
export function ModerationHistory({
  scope,
  admin,
}: {
  scope: Scope;
  admin: NonNullable<Snapshot["admin"]>;
}) {
  const rows = useModerationHistory(scope, admin);
  return <History rows={rows} scope={scope} />;
}
export function History({ rows, scope }: { rows: CaseEntry[]; scope?: Scope }) {
  const locale = useLocale(),
    t = useTranslations();
  const labels: Record<string, string> = auditLabels[locale as keyof typeof auditLabels];
  return (
    <Card className="min-w-0 gap-3 p-4 wrap-anywhere board:p-6">
      {!rows.length && <Empty>{t("empty")}</Empty>}
      <ItemGroup className="divide-y divide-border">
        {rows.map((row, i) => (
          <Item
            role="listitem"
            className="gap-3 rounded-none px-0 py-3 text-sm board:text-base"
            key={row.operationId ?? row.id ?? i}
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
            {scope && row.status && <CaseStatus scope={scope} entry={row} />}
            <span className="ml-auto text-primary">
              {new Date(row.createdAt).toLocaleString(locale)}
            </span>
          </Item>
        ))}
      </ItemGroup>
    </Card>
  );
}
