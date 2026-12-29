"use client";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { Settings } from "@fernn/contract";
import { useDashboardStore, type Draft, type DraftKey } from "@/stores/dashboard";

export type Edit = Settings[DraftKey];
type Values = Record<string, unknown>;

export function changesFrom(base: Values, values: Values) {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([key, value]) =>
        key !== "revision" && key !== "kind" && JSON.stringify(value) !== JSON.stringify(base[key]),
    ),
  );
}
export function useSettingsForm(guild: string, initial: Edit) {
  const store = useDashboardStore();
  const kind = initial.kind;
  const [restored] = useState(() => store.getState().drafts[guild]?.[kind]);
  const [base, setBase] = useState(restored?.base ?? initial);
  const [post, source] = useState(restored?.post ?? "newPost");
  const methods = useForm<Values>({ defaultValues: { ...base, ...restored?.changes } });
  const { control, reset, setValue, getValues } = methods;
  const form: Values = useWatch({ control });
  const changes = changesFrom(base, form);
  const dirty = Object.keys(changes).length > 0 || post !== "newPost";
  const conflict = dirty && JSON.stringify(initial) !== JSON.stringify(base);
  function mark(next: Values, mode: string, original: Edit) {
    const diff = changesFrom(original, next);
    const draft: Draft | undefined =
      Object.keys(diff).length || mode !== "newPost"
        ? { base: original, changes: diff, post: mode }
        : undefined;
    store.getState().mark(guild, kind, draft);
  }
  function edit(key: string, value: unknown) {
    setValue(key, value, { shouldDirty: true });
    mark(getValues(), post, base);
  }
  function setMode(mode: string) {
    source(mode);
    setValue("message", null, { shouldDirty: true });
    setValue("title", "", { shouldDirty: true });
    mark(getValues(), mode, base);
  }
  useEffect(() => {
    if (!dirty && JSON.stringify(base) !== JSON.stringify(initial)) {
      setBase(initial);
      reset(initial);
    }
  }, [base, initial, dirty, reset]);
  function discard(next: Edit = initial) {
    store.getState().mark(guild, kind, undefined);
    setBase(next);
    source("newPost");
    reset(next);
  }
  function reapply() {
    const updated = { ...initial, ...changes };
    setBase(initial);
    reset(updated);
    mark(updated, post, initial);
  }
  return { methods, form, edit, post, setMode, discard, reapply, dirty, conflict, changes };
}
