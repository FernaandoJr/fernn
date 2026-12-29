"use client";
import { useTranslations } from "next-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export function ReviewChanges({
  current,
  changes,
  reapply,
}: {
  current: Record<string, unknown>;
  changes: Record<string, unknown>;
  reapply: () => void;
}) {
  const t = useTranslations();
  const fields = Object.keys(changes);
  function display(value: unknown): string {
    if (value == null || value === "") return "—";
    if (Array.isArray(value)) return value.length ? value.map(display).join(", ") : "—";
    if (typeof value === "boolean") return t(value ? "valueEnabled" : "off");
    if (typeof value === "string" || typeof value === "number") return String(value);
    return "—";
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button">{t("reviewChanges")}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[85dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("reviewChanges")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("draftConflict")} {t("draftFields", { count: fields.length })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {fields.map((key) => (
          <div key={key} className="grid min-w-0 gap-1 text-sm wrap-anywhere">
            <strong>{t.has(key) ? t(key) : key}</strong>
            <p className="text-muted-foreground">
              {t("serverVersion")} · {display(current[key])}
            </p>
            <p>
              {t("draftVersion")} · {display(changes[key])}
            </p>
          </div>
        ))}
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={reapply}>{t("reapplyDraft")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
