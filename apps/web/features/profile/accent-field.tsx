"use client";
import { useId } from "react";
import { useTranslations } from "next-intl";
import { RestartLineDuotone } from "@icons-d2/react/icons/restart-line-duotone";
import { Button } from "@/components/ui/button";
import {
  ColorPicker,
  ColorPickerContent,
  ColorPickerInput,
  formatColor,
} from "@/components/ui/color-picker";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";

export default function AccentField({
  value,
  fallback,
  onChange,
}: {
  value: string | null;
  fallback: string;
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  const t = useTranslations();
  return (
    <Field className="w-full max-w-xs gap-2">
      <div className="flex items-center justify-between gap-2">
        <FieldLabel className="text-muted-foreground" htmlFor={id}>
          {t("accent")}
        </FieldLabel>
        <Button
          variant="ghost"
          size="sm"
          type="button"
          aria-pressed={value === null}
          onClick={() => onChange(null)}
        >
          <RestartLineDuotone aria-hidden />
          {t("auto")}
        </Button>
      </div>
      <ColorPicker
        id={id}
        value={value ?? fallback}
        onValueChange={onChange}
        format="hex"
        i18n={{
          labels: {
            placeholder: t("pickerPlaceholder"),
            panelLabel: t("pickerPanelLabel"),
            openPicker: t("pickerOpenPicker"),
            area: t("pickerArea"),
            hue: t("pickerHue"),
            saturation: t("pickerSaturation"),
            brightness: t("pickerBrightness"),
            lightness: t("pickerLightness"),
            chroma: t("pickerChroma"),
            red: t("pickerRed"),
            green: t("pickerGreen"),
            blue: t("pickerBlue"),
            alpha: t("pickerAlpha"),
            hex: t("pickerHex"),
            format: t("pickerFormat"),
            eyeDropper: t("pickerEyeDropper"),
            copy: t("pickerCopy"),
            copied: t("pickerCopied"),
            clear: t("pickerClear"),
            swatches: t("pickerSwatches"),
          },
          functions: { getColorName: (color) => formatColor(color, "hex") },
        }}
      >
        <ColorPickerInput
          aria-describedby={id + "-description"}
          className="h-11 bg-background text-foreground"
        />
        <ColorPickerContent
          collisionPadding={8}
          className="max-h-[var(--radix-popover-content-available-height)] w-[var(--radix-popover-trigger-width)] overflow-y-auto border-border"
        />
      </ColorPicker>
      <FieldDescription id={id + "-description"}>{t("pickerHint")}</FieldDescription>
    </Field>
  );
}
