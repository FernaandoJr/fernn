import type { CaseEntry, Snapshot } from "@fernn/contract";
import { useLocale, useTranslations } from "next-intl";
import { RecordTable } from "@/components/record-table";
import auditLabels from "@/lib/audit-labels.json";
import { CaseStatus, useModerationHistory } from "./operations";
import type { Scope } from "@/features/dashboard/api";
import { Batches } from "@/features/dashboard/batches";
export function ModerationHistory({
  scope,
  admin,
}: {
  scope: Scope;
  admin: NonNullable<Snapshot["admin"]>;
}) {
  const rows = useModerationHistory(scope, admin);
  return (
    <Batches source="cases" scope={scope}>
      {(data, authorize, first) => (
        <History
          rows={first ? rows : (data.admin?.cases ?? [])}
          scope={scope}
          authorize={authorize}
        />
      )}
    </Batches>
  );
}
export function History({
  rows,
  scope,
  authorize,
}: {
  rows: CaseEntry[];
  scope?: Scope;
  authorize?: () => Promise<boolean>;
}) {
  const locale = useLocale(),
    t = useTranslations();
  const labels: Record<string, string> = auditLabels[locale as keyof typeof auditLabels];
  return (
    <RecordTable
      authorize={authorize}
      title={t(scope ? "moderation" : "audit")}
      headers={[
        t("recordType"),
        t("actor"),
        t("subject"),
        t("recordDate"),
        ...(scope ? [t("status")] : []),
      ]}
      filter={0}
      items={rows.map((row, i) => ({
        id: row.operationId ?? row.id ?? [row.action, row.createdAt, i].join("-"),
        exportable: row.status !== "unknown" && row.status !== "pending",
        values: [
          labels[row.action] ?? row.action,
          row.actorId ?? "—",
          row.targetId ?? "—",
          row.createdAt,
          ...(scope ? [row.status ?? "—"] : []),
        ],
        cells: [
          null,
          row.actorId && (
            <small key="actor">
              {t("actor")} · {row.actorId}
            </small>
          ),
          row.targetId && (
            <small key="target">
              {t("subject")} · {row.targetId}
            </small>
          ),
          new Date(row.createdAt).toLocaleString(locale),
          scope && row.status && <CaseStatus key="state" scope={scope} entry={row} />,
        ],
      }))}
    />
  );
}
export function AuditTable({ scope }: { scope: Scope }) {
  return (
    <Batches scope={scope} source="audit">
      {(data, authorize) => <History rows={data.admin?.audit ?? []} authorize={authorize} />}
    </Batches>
  );
}
export function ReactionTable({ scope }: { scope: Scope }) {
  const t = useTranslations();
  return (
    <Batches scope={scope} source="reactions">
      {(data, authorize) => (
        <RecordTable
          title={t("reaction")}
          authorize={authorize}
          headers={[t("messageId"), t("channel"), t("emoji"), t("role")]}
          filter={1}
          items={(data.admin?.reactions ?? []).map((row) => ({
            id: row.message,
            values: [
              row.message,
              row.channel,
              row.pairs.map((p) => p.emoji).join(" "),
              row.pairs
                .map((p) => data.admin?.roles.find((r) => r.id === p.role)?.name ?? p.role)
                .join(", "),
            ],
            detail: () => (
              <a
                className="underline"
                href={[
                  "https://discord.com/channels",
                  scope.guildId,
                  row.channel,
                  row.message,
                ].join("/")}
              >
                {t("recordsView")} · Discord
              </a>
            ),
          }))}
        />
      )}
    </Batches>
  );
}
