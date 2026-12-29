"use client";
import { useFormState } from "react-hook-form";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ReviewChanges } from "./review";
import type { Edit } from "./use-settings-form";

export function FormActions({
  notice,
  dirty,
  discard,
  conflict,
  current,
  changes,
  reapply,
  hasFile,
}: {
  notice: string;
  dirty: boolean;
  discard: () => void;
  conflict: boolean;
  current: Edit;
  changes: Record<string, unknown>;
  reapply: () => void;
  hasFile: boolean;
}) {
  const { isSubmitting } = useFormState();
  const t = useTranslations();
  return (
    <>
      {hasFile && <p className="text-sm text-muted-foreground">{t("fileReminder")}</p>}
      {notice && (
        <Alert role="status" className="w-fit">
          <AlertDescription>{t(notice)}</AlertDescription>
        </Alert>
      )}
      {(dirty || isSubmitting) && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border bg-popover p-3 shadow-lg">
          <span className="mr-auto text-sm" aria-live="polite">
            {t(conflict ? "draftConflict" : isSubmitting ? "savingChanges" : "unsaved")}
          </span>
          <Button variant="secondary" type="button" onClick={discard} disabled={isSubmitting}>
            {t("discardChanges")}
          </Button>
          {conflict ? (
            <ReviewChanges current={current} changes={changes} reapply={reapply} />
          ) : (
            <Button size="lg" disabled={isSubmitting} type="submit">
              {isSubmitting && <Spinner />}
              {t(current.kind === "reaction" ? "newReaction" : "save")}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
