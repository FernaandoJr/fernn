import { useFormContext, useWatch } from "react-hook-form";
import type { Settings, Snapshot, Option } from "@fernn/contract";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Choice } from "@/components/choice";
import { FieldSet, FieldLegend, FieldDescription } from "@/components/ui/field";
export type EditField = (key: string, value: unknown) => void;
export type ConfigData = Pick<Snapshot, "player" | "server" | "media"> & {
  admin?: Pick<
    NonNullable<Snapshot["admin"]>,
    "roles" | "channels" | "hubs" | "privateChannels" | "reactions"
  >;
};
export type Props = { edit: EditField; data: ConfigData };
export const options = (keys: readonly string[], label: (key: string) => string = (key) => key) =>
  keys.map((id) => ({ id, name: label(id) }));

export function useControls<K extends keyof Settings>(edit: EditField) {
  type Field = K extends keyof Settings ? keyof Settings[K] & string : never;
  const { control } = useFormContext<Record<string, unknown>>();
  const form = useWatch({ control });
  const t = useTranslations();
  function value(key: Field) {
    const v = form[key];
    return typeof v === "string" || typeof v === "number" ? String(v) : "";
  }
  function field(key: Field, label: string = key, type = "text") {
    return (
      <Label className="flex min-w-0 flex-col items-stretch gap-2 text-muted-foreground" key={key}>
        {t(label)}
        <Input
          type={type}
          className={type === "color" ? "h-11 max-w-36 cursor-pointer p-1" : "h-11 text-foreground"}
          value={value(key) || (type === "color" ? "#c19bff" : "")}
          onChange={(e) =>
            edit(key, type === "number" && e.target.value ? e.target.valueAsNumber : e.target.value)
          }
        />
      </Label>
    );
  }
  function select(key: Field, list: Option[], optional = false, label: string = key) {
    return (
      <Choice
        label={t(label)}
        value={value(key)}
        options={list}
        emptyLabel={optional ? t(key === "locale" ? "auto" : "off") : undefined}
        onChange={(id) => edit(key, id || null)}
      />
    );
  }
  function check(key: Field) {
    return (
      <Label className="mt-2 mr-5 inline-flex w-fit items-center gap-2 leading-normal">
        <Switch checked={!!form[key]} onCheckedChange={(checked) => edit(key, checked)} />
        {t(String(key))}
      </Label>
    );
  }
  function multiple(key: Field, list: Option[]) {
    const selected = form[key] as string[];
    return (
      <FieldSet className="block">
        <FieldLegend variant="label" className="text-muted-foreground">
          {t(String(key))}
        </FieldLegend>
        {!list.length && <FieldDescription>{t("empty")}</FieldDescription>}
        {list.map((o) => (
          <Label
            className="mt-2 mr-5 inline-flex w-fit items-center gap-2 leading-normal"
            key={o.id}
          >
            <Checkbox
              checked={selected.includes(o.id)}
              onCheckedChange={(checked) =>
                edit(key, checked ? [...selected, o.id] : selected.filter((id) => id !== o.id))
              }
            />
            {o.name}
          </Label>
        ))}
      </FieldSet>
    );
  }
  function area(key: Field) {
    return (
      <Label className="flex min-w-0 flex-col items-stretch gap-2 text-muted-foreground">
        {t(String(key))}
        <Textarea
          className="text-foreground"
          rows={4}
          value={value(key)}
          onChange={(e) => edit(key, e.target.value)}
        />
      </Label>
    );
  }

  return { t, form, value, field, area, check, select, multiple };
}
