import { useTranslations } from "next-intl";
import type { RefObject } from "react";
import { validFile } from "./upload";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import type { EditField } from "../settings/controls";
export function ImageInput({
  kind,
  edit,
  input,
  clearFile,
  report,
  chooseFile,
}: {
  kind: string;
  edit: EditField;
  input: RefObject<HTMLInputElement | null>;
  clearFile: () => void;
  report: (value: string) => void;
  chooseFile: (file: File) => void;
}) {
  const t = useTranslations();
  return (
    <>
      <Label className="flex min-w-0 flex-col items-stretch gap-2 text-muted-foreground">
        {t(kind === "card" ? "cardImage" : "image")}
        <Input
          ref={input}
          type="file"
          className="h-11 cursor-pointer text-foreground file:mr-3 file:text-primary"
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
      </Label>
      <Button
        variant="ghost"
        type="button"
        className="self-start text-primary"
        onClick={() => {
          clearFile();
          edit("image", null);
        }}
      >
        {t("remove")}
      </Button>
    </>
  );
}
