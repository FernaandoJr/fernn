"use client";
import { asFailure, writeMessage } from "@/lib/http/errors";
import { Card } from "./ui/card";
import { FieldSet } from "./ui/field";
import { useState, useEffect, useRef } from "react";
import { previewUrl } from "../lib/media";
import { useImagePreview, useImageUpload } from "@/features/media/use-image";
import { ImageInput } from "@/features/media/image-input";
import { Greeting } from "@/features/community/greeting";
import { CommunityFields } from "@/features/community/fields";
import { ProfileFields } from "@/features/profile/fields";
import { SecurityFields } from "@/features/security/fields";
import type { ConfigData } from "@/features/settings/controls";
import { action, type Reply } from "@fernn/contract";
import { FormProvider } from "react-hook-form";
import { PendingSetting } from "@/features/settings/pending";
import { FormActions } from "@/features/settings/form-actions";
import { useSettingsForm, type Edit } from "@/features/settings/use-settings-form";

export function Editor({
  initial,
  data,
  save,
}: {
  initial: Edit;
  data: ConfigData;
  save: (a: Edit) => Promise<Reply>;
}) {
  const [file, chooseFile] = useState<File>();
  const state = useSettingsForm(data.server.id, initial, !!file);
  const { form, methods, post, setMode, discard, edit: update } = state;
  const [notice, report] = useState("");
  const busy = methods.formState.isSubmitting;
  function edit(key: string, value: unknown) {
    methods.clearErrors();
    update(key, value);
    report("");
  }
  const kind = initial.kind;

  const scope = { actorId: data.player.id, guildId: data.server.id };
  const localUrl = useImagePreview(file);
  const uploadTask = useImageUpload(scope);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!file) return;
    function warn(e: BeforeUnloadEvent) {
      if (document.documentElement.inert) return;
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [file]);
  const purpose = kind === "card" || kind === "welcome" || kind === "farewell" ? kind : undefined;
  const picture =
    localUrl ??
    (purpose && data.media?.[purpose] && form.image !== null
      ? previewUrl(data.server.id, purpose, Number(form.revision))
      : undefined);
  function clearFile() {
    chooseFile(undefined);
    if (input.current) input.current.value = "";
  }

  function content() {
    const props = { data, edit };
    const upload = (
      <ImageInput
        invalid={notice === "invalidImage"}
        file={file}
        hasImage={!!picture}
        {...{ kind, edit, input, chooseFile, clearFile, report }}
      />
    );
    switch (kind) {
      case "language":
      case "card":
        return <ProfileFields {...props} {...{ kind, upload, picture }} />;
      case "welcome":
      case "farewell":
        return <Greeting {...props} {...{ kind, upload, picture }} />;
      case "levels":
      case "voice":
      case "roles":
      case "reaction":
        return <CommunityFields {...props} {...{ kind, post, setMode }} />;
      default:
        return <SecurityFields {...props} kind={kind} />;
    }
  }
  async function submit() {
    if (pending.current || state.conflict || (!state.dirty && !file)) return;
    const value = (key: string) => (typeof form[key] === "string" ? form[key] : "");
    const parsed = action.safeParse(methods.getValues());
    if (
      !parsed.success ||
      parsed.data.kind === "read" ||
      parsed.data.kind === "notice" ||
      parsed.data.kind === "moderate"
    ) {
      report("invalid");
      return;
    }
    const missing =
      kind === "reaction"
        ? ["channel", post === "existing" ? "message" : "title", "emoji", "role"].find(
            (key) => !value(key).trim(),
          )
        : kind === "welcome" || kind === "farewell"
          ? file && !value("channel")
            ? "channel"
            : value("channel") && !value("text").trim()
              ? "text"
              : undefined
          : undefined;
    if (missing) {
      methods.setError(missing, { type: "required", message: "invalid" });
      return;
    }
    const submitted = state.draft;
    const controller = new AbortController();
    pending.current = controller;
    try {
      const body = parsed.data;
      if (file && (body.kind === "welcome" || body.kind === "farewell" || body.kind === "card")) {
        if (body.kind !== "card" && !body.channel) {
          report("invalid");
          return;
        }
        body.image = await uploadTask.send(
          file,
          { ...scope, purpose: body.kind, revision: body.revision },
          AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
        );
      }
      if (controller.signal.aborted) return;
      const next = await save(body);
      if (controller.signal.aborted) return;
      if (next.ok) {
        const latest =
          kind === "card" || kind === "language"
            ? next.data.personal[kind]
            : next.data.admin?.settings[kind];
        if (latest) discard(latest, submitted);
        clearFile();
      }
      report(next.ok ? "saved" : writeMessage(next.error, kind));
    } catch (error) {
      if (!controller.signal.aborted) report(asFailure(error));
    } finally {
      pending.current = null;
    }
  }
  return (
    <Card className="min-w-0 w-full max-w-4xl wrap-anywhere p-4 board:p-6">
      <PendingSetting scope={scope} current={initial} />
      <FormProvider {...methods}>
        <form
          noValidate
          onSubmit={(e) => {
            void methods.handleSubmit(submit, () => report(""))(e);
          }}
        >
          <FieldSet disabled={busy} className="min-w-0 gap-6">
            {content()}
            <FormActions
              current={initial}
              changes={state.changes}
              dirty={state.dirty || !!file}
              conflict={state.conflict}
              reapply={state.reapply}
              hasFile={!!file}
              notice={uploadTask.phase ?? (notice === "invalidImage" ? "" : notice)}
              discard={() => {
                discard();
                clearFile();
                report("");
              }}
            />
          </FieldSet>
        </form>
      </FormProvider>
    </Card>
  );
}
