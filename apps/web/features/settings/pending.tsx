"use client";
import { useMutationState } from "@tanstack/react-query";
import { action } from "@fernn/contract";
import { useTranslations } from "next-intl";
import { writeKey } from "../dashboard/queries";
import type { Scope } from "../dashboard/api";
import type { Edit } from "./use-settings-form";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";

export function PendingSetting({ scope, current }: { scope: Scope; current: Edit }) {
  const t = useTranslations();
  const pending = useMutationState({
    filters: { mutationKey: [...writeKey(scope), current.kind], status: "pending" },
    select: ({ state }) => {
      const result = action.safeParse(state.variables);
      if (result.success && result.data.kind === current.kind) return result.data;
    },
  }).at(-1);
  if (!pending || !["reaction", "protection", "raid", "logs"].includes(current.kind)) return null;
  const confirmed =
    current.kind === "logs"
      ? (current.channel ?? t("off"))
      : current.kind === "protection" || current.kind === "raid"
        ? t(current.mode)
        : undefined;
  const label =
    pending.kind === "reaction"
      ? pending.message
        ? "linkingReaction"
        : "publishingReaction"
      : confirmed
        ? "operationPending"
        : "savingChanges";
  return (
    <div aria-live="polite" className="mb-4 flex flex-wrap items-center gap-2 text-sm">
      <Badge variant="secondary">
        <Spinner aria-hidden="true" />
        {t(label)}
      </Badge>
      {pending.kind === "reaction" && (
        <span>
          {pending.emoji} · {pending.message ?? pending.title}
        </span>
      )}
      {confirmed && (
        <span>
          {t("lastConfirmed")} · {confirmed}
        </span>
      )}
    </div>
  );
}
