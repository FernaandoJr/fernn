"use client";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { settings, type Settings } from "@fernn/contract";
import {
  useDashboardStore,
  useDiscardDraft,
  useSectionDraft,
  type Draft,
  type DraftKey,
} from "@/stores/dashboard";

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
export function useSettingsForm(guild: string, initial: Edit, hasFile = false) {
  const store = useDashboardStore();
  const kind = initial.kind;
  const draft = useSectionDraft(guild, kind);
  const remove = useDiscardDraft(guild, kind);
  const [base, setBase] = useState(draft?.base ?? initial);
  const post = draft?.post ?? "newPost";
  const methods = useForm<Values>({
    defaultValues: { ...initial, ...draft?.changes },
    resolver: (values) => {
      const result = settings[kind].safeParse(values);
      if (result.success) return { values: result.data, errors: {} };
      const field = String(result.error.issues[0]?.path[0] ?? "root");
      return { values: {}, errors: { [field]: { type: "validate", message: "invalid" } } };
    },
  });
  const { control, reset, setValue } = methods;
  const form: Values = useWatch({ control });
  const changes = draft?.changes ?? {};
  const dirty = !!draft || hasFile;
  const conflict = dirty && JSON.stringify(initial) !== JSON.stringify(base);
  function mark(changes: Values, mode: string, original: Edit) {
    const draft: Draft | undefined =
      Object.keys(changes).length || mode !== "newPost"
        ? { base: original, changes, post: mode }
        : undefined;
    store.getState().mark(guild, kind, draft);
  }
  function edit(key: string, value: unknown) {
    setValue(key, value, { shouldDirty: true });
    const patch = { ...store.getState().drafts[guild]?.[kind]?.changes };
    if (JSON.stringify(value) === JSON.stringify((initial as Values)[key])) delete patch[key];
    else patch[key] = value;
    mark(patch, post, base);
  }
  function setMode(mode: string) {
    setValue("message", null, { shouldDirty: true });
    setValue("title", "", { shouldDirty: true });
    mark(changesFrom(initial, methods.getValues()), mode, base);
  }
  useEffect(() => {
    if (!dirty) {
      if (JSON.stringify(base) !== JSON.stringify(initial)) {
        setBase(initial);
        reset(initial);
      }
      return;
    }
    // Keep the original revision until explicit review, but refresh untouched fields.
    if (conflict) {
      const patch = store.getState().drafts[guild]?.[kind]?.changes ?? {};
      for (const [field, value] of Object.entries(initial)) {
        if (field === "revision" || Object.hasOwn(patch, field)) continue;
        if (JSON.stringify(methods.getValues(field)) !== JSON.stringify(value))
          setValue(field, value);
      }
    }
  }, [base, initial, dirty, reset, conflict, methods, store, guild, kind, setValue]);
  function discard(next: Edit = initial, expected: Draft | undefined = draft) {
    if (!remove(expected) && store.getState().drafts[guild]?.[kind]) return;
    setBase(next);
    reset(next);
  }
  function reapply() {
    const updated = { ...initial, ...changes };
    setBase(initial);
    reset(updated);
    mark(changesFrom(initial, updated), post, initial);
  }
  return { methods, draft, form, edit, post, setMode, discard, reapply, dirty, conflict, changes };
}
