import { ImagePlus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type RefObject } from "react";
import { validFile } from "./upload";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import type { EditField } from "../settings/controls";
export function ImageInput({
  file,
  hasImage,
  invalid,
  kind,
  edit,
  input,
  clearFile,
  report,
  chooseFile,
}: {
  kind: string;
  file: File | undefined;
  hasImage: boolean;
  invalid: boolean;
  edit: EditField;
  input: RefObject<HTMLInputElement | null>;
  clearFile: () => void;
  report: (value: string) => void;
  chooseFile: (file: File) => void;
}) {
  const t = useTranslations();
  const message = useId();
  return (
    <>
      <Label className="flex min-w-0 flex-col items-stretch gap-2 text-muted-foreground">
        {t(kind === "card" ? "cardImage" : "image")}
        <span className="flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-md border border-input px-3 py-2 text-foreground focus-within:ring-2 focus-within:ring-ring">
          <ImagePlus className="size-4 shrink-0" aria-hidden />
          {t("chooseImage")}
          <span className="min-w-0 flex-1 truncate text-sm font-normal text-muted-foreground">
            {file?.name ?? t("noFile")}
          </span>
          <Input
            ref={input}
            type="file"
            aria-invalid={invalid}
            aria-describedby={invalid ? message : undefined}
            aria-label={t(kind === "card" ? "cardImage" : "image")}
            className="sr-only"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (!validFile(file)) {
                clearFile();
                report("invalidImage");
                return;
              }
              chooseFile(file);
              edit("image", undefined);
            }}
          />
        </span>
      </Label>
      {invalid && (
        <p className="text-sm text-destructive" role="alert" id={message}>
          {t("invalidImage")}
        </p>
      )}
      {hasImage && (
        <Button
          variant="ghost"
          type="button"
          className="self-start text-primary"
          onClick={() => {
            clearFile();
            edit("image", null);
          }}
        >
          <Trash2 aria-hidden />
          {t("remove")}
        </Button>
      )}
    </>
  );
}
