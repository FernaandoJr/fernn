"use client";

import { useId } from "react";
import { Field, FieldLabel } from "./ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

type ChoiceProps = {
  label: string;
  value: string;
  options: readonly { id: string; name: string }[];
  onChange: (id: string) => void;
  emptyLabel?: string;
  compact?: boolean;
  errorId?: string | undefined;
};

// Discord IDs and the configured enum values never use this reserved option.
const empty = "__none__";

export function Choice({
  label,
  value,
  options,
  onChange,
  emptyLabel,
  compact,
  errorId,
}: ChoiceProps) {
  const id = useId();
  return (
    <Field className={compact ? "min-w-0 max-w-60" : "min-w-0"}>
      <FieldLabel className={compact ? "sr-only" : "text-muted-foreground"} htmlFor={id}>
        {label}
      </FieldLabel>
      <Select
        value={value || (emptyLabel ? empty : "")}
        onValueChange={(key) => {
          if (key) onChange(key === empty ? "" : key);
        }}
      >
        <SelectTrigger
          id={id}
          aria-invalid={!!errorId}
          aria-describedby={errorId}
          className={
            compact
              ? "w-full min-w-0 data-[size=default]:h-10 max-md:data-[size=default]:h-12 bg-card text-foreground [&_[data-slot=select-value]]:truncate"
              : "w-full min-w-0 text-base text-foreground data-[size=default]:h-10 max-md:data-[size=default]:h-12"
          }
        >
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent position="popper" className="max-w-[calc(100vw-2rem)]">
          {emptyLabel && <SelectItem value={empty}>{emptyLabel}</SelectItem>}
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
