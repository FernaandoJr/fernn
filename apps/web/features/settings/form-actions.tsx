"use client";
import { useRef, useLayoutEffect, useState } from "react";
import { useFormState } from "react-hook-form";
import { useTranslations } from "next-intl";
import { FieldError } from "@/components/ui/field";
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
  const { isSubmitting, errors, isDirty } = useFormState();
  const t = useTranslations();
  const summary = useRef<HTMLDivElement>(null);
  const [inline, setInline] = useState(false);
  const invalid = Object.keys(errors)[0];
  useLayoutEffect(() => {
    if (!invalid || isSubmitting) return;
    const control = summary.current
      ?.closest("form")
      ?.querySelector<HTMLElement>('[aria-invalid="true"]');
    setInline(!!control);
    control?.focus();
  }, [invalid, isSubmitting]);
  return (
    <>
      {hasFile && <p className="text-sm text-muted-foreground">{t("fileReminder")}</p>}
      <div ref={summary} className="contents">
        {!inline &&
          Object.keys(errors).map((key) => (
            <FieldError key={key}>
              {key === "voice" && current.kind === "levels"
                ? t("voiceXp") + " · "
                : t.has(key)
                  ? t(key) + " · "
                  : ""}
              {t("invalid")}
            </FieldError>
          ))}
      </div>
      {!invalid && notice && (
        <Alert role="status" className="w-fit">
          <AlertDescription>{t(notice)}</AlertDescription>
        </Alert>
      )}
      {(dirty || isSubmitting) && (
        <div
          data-edited={isDirty}
          className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-popover p-3 shadow-md max-md:[&_button]:min-h-12"
        >
          <span
            className="mr-auto text-sm"
            aria-live={
              isSubmitting && ["reaction", "protection", "raid", "logs"].includes(current.kind)
                ? "off"
                : "polite"
            }
          >
            {t(conflict ? "draftConflict" : isSubmitting ? "savingChanges" : "unsaved")}
          </span>
          <Button variant="secondary" type="button" onClick={discard} disabled={isSubmitting}>
            {t("discardChanges")}
          </Button>
          {conflict ? (
            <ReviewChanges current={current} changes={changes} reapply={reapply} />
          ) : (
            <Button size="lg" disabled={isSubmitting} type="submit">
              {isSubmitting && <Spinner aria-hidden="true" />}
              {t(current.kind === "reaction" ? "newReaction" : "save")}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
