"use client";
import { Player } from "./player";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Checkbox } from "./ui/checkbox";
import { Switch } from "./ui/switch";
import { Choice } from "./choice";
import { FieldSet, FieldLegend, FieldDescription, FieldGroup } from "./ui/field";
import { Card, CardDescription } from "./ui/card";
import { Alert, AlertDescription } from "./ui/alert";
import { Label } from "./ui/label";
import { useState, useEffect, useRef } from "react";
import { previewUrl, uploadImage } from "../lib/media";
import { Spinner } from "./ui/spinner";
import { useTranslations } from "next-intl";
import {
  action,
  formats,
  themes,
  groups,
  rules,
  type Snapshot,
  type Option,
  type Action,
  type Reply,
} from "@fernn/contract";
import { languages } from "../lib/locales";
type Fields = Record<string, unknown>;
type Edit = Exclude<Action, { kind: "read" | "moderate" }>;
const options = (keys: readonly string[], label: (key: string) => string = (key) => key) =>
  keys.map((id) => ({ id, name: label(id) }));
export function Editor({
  initial,
  data,
  save,
  demo,
}: {
  initial: Edit;
  data: Snapshot;
  save: (a: Action) => Promise<Reply>;
  demo: boolean;
}) {
  const t = useTranslations();
  const { admin } = data;
  const [form, set] = useState<Fields>(initial),
    [post, source] = useState("newPost"),
    [notice, report] = useState(""),
    [busy, wait] = useState(false);
  const edit = (key: string, value: unknown) => {
    set((previous) => ({ ...previous, [key]: value }));
    report("");
  };
  const kind = initial.kind;
  const [file, chooseFile] = useState<File>();
  const [localUrl, showLocal] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!file) {
      showLocal(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    showLocal(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const purpose = kind === "card" || kind === "welcome" || kind === "farewell" ? kind : undefined;
  const picture =
    localUrl ??
    (purpose && data.media?.[purpose] && form.image !== null && !demo
      ? previewUrl(data.server.id, purpose, Number(form.revision))
      : undefined);
  function clearFile() {
    chooseFile(undefined);
    if (input.current) input.current.value = "";
  }
  function value(key: string) {
    const v = form[key];
    return typeof v === "string" || typeof v === "number" ? String(v) : "";
  }
  function field(key: string, label = key, type = "text") {
    return (
      <Label className="flex min-w-0 flex-col items-stretch gap-2 text-muted-foreground" key={key}>
        {t(label)}
        <Input
          type={type}
          className={type === "color" ? "h-11 max-w-36 cursor-pointer p-1" : "h-11 text-foreground"}
          value={value(key) || (type === "color" ? "#c19bff" : "")}
          onChange={(e) => edit(key, type === "number" ? e.target.valueAsNumber : e.target.value)}
        />
      </Label>
    );
  }
  function select(key: string, list: Option[], optional = false, label = key) {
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
  function check(key: string) {
    return (
      <Label className="mt-2 mr-5 inline-flex w-fit items-center gap-2 leading-normal">
        <Switch checked={!!form[key]} onCheckedChange={(checked) => edit(key, checked)} />
        {t(key)}
      </Label>
    );
  }
  function multiple(key: string, list: Option[]) {
    const selected = form[key] as string[];
    return (
      <FieldSet className="block">
        <FieldLegend variant="label" className="text-muted-foreground">
          {t(key)}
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
  function area(key: string) {
    return (
      <Label className="flex min-w-0 flex-col items-stretch gap-2 text-muted-foreground">
        {t(key)}
        <Textarea
          className="text-foreground"
          rows={4}
          value={value(key)}
          onChange={(e) => edit(key, e.target.value)}
        />
      </Label>
    );
  }
  const upload = (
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
            if (
              file.size < 512 ||
              file.size > 5242880 ||
              !/\.(jpe?g|png|webp|gif)$/i.test(file.name) ||
              !/^image\/(jpeg|png|gif|webp)$/.test(file.type)
            ) {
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
  function content() {
    if (kind === "language")
      return select(
        "locale",
        options(Object.keys(languages), (key) => languages[key as keyof typeof languages]),
        true,
        "language",
      );
    if (kind === "card")
      return (
        <>
          <Player
            player={data.player}
            card={{
              theme: themes.find((theme) => theme === form.theme) ?? "auto",
              accent: value("accent") || null,
              image: picture,
            }}
          />
          {select(
            "theme",
            options(themes, (key) => t("theme" + key.charAt(0).toUpperCase() + key.slice(1))),
          )}
          {field("accent", "accent", "color")}
          <Button
            variant="ghost"
            type="button"
            className="self-start text-primary"
            onClick={() => edit("accent", null)}
          >
            {t("auto")}
          </Button>
          {upload}
        </>
      );
    if (!admin) return null;
    const { channels, privateChannels, roles, hubs } = admin;
    switch (kind) {
      case "welcome":
      case "farewell":
        return (
          <>
            {select("channel", channels, true)}
            {area("text")}
            <div className="flex flex-wrap gap-1.5 [&_button]:bg-muted [&_button]:text-primary">
              {["{user}", "{server}", "{memberCount}"].map((token) => (
                <Button
                  variant="ghost"
                  type="button"
                  key={token}
                  onClick={() => edit("text", value("text") + token)}
                >
                  {token}
                </Button>
              ))}
            </div>
            {kind === "farewell" && multiple("reasons", options(["leave", "kick", "ban"], t))}
            {upload}
            <Card data-testid="greeting-preview" className="gap-2 bg-muted p-5">
              <CardDescription>{t("preview")}</CardDescription>
              <p>
                {value("text")
                  .replaceAll("{user}", "@" + data.player.name)
                  .replaceAll("{server}", data.server.name)
                  .replaceAll("{memberCount}", String(data.server.members))}
              </p>
              {picture && (
                <img
                  className="max-h-75 rounded-xl object-contain"
                  alt={t("preview")}
                  src={picture}
                />
              )}
            </Card>
          </>
        );
      case "levels":
        return (
          <>
            {check("enabled")}
            {check("colors")}
            {select(
              "format",
              options(formats, (id) => id.replace("{level}", "2")),
            )}
            {select("announce", channels, true)}
            <FieldGroup className="grid gap-4 board:grid-cols-2">
              {["message", "voice", "max", "daily", "cooldown"].map((key) =>
                field(key, key === "voice" ? "voiceXp" : key, "number"),
              )}
            </FieldGroup>
          </>
        );
      case "voice":
        return select("channel", hubs, true);
      case "roles":
        return (
          <>
            {multiple("humans", roles)}
            {multiple("bots", roles)}
            {multiple("selectable", roles)}
          </>
        );
      case "reaction":
        return (
          <>
            {admin.reactions.map((r) => (
              <Button
                asChild
                variant="link"
                className="h-auto justify-start whitespace-normal wrap-anywhere"
                key={r.message}
              >
                <a
                  href={
                    "https://discord.com/channels/" +
                    data.server.id +
                    "/" +
                    r.channel +
                    "/" +
                    r.message
                  }
                >
                  {r.pairs.map((p) => p.emoji).join(" ")} · {r.message}
                </a>
              </Button>
            ))}
            <Choice
              label={t("reactionMode")}
              value={post}
              options={options(["newPost", "existing"], t)}
              onChange={(mode) => {
                source(mode);
                edit("message", null);
                edit("title", "");
              }}
            />
            {select("channel", channels, true)}
            {post === "existing" ? field("message", "messageId") : field("title")}
            {field("emoji")}
            {select("role", roles, true)}
          </>
        );
      case "protection":
        return (
          <>
            <FieldDescription>{t("protectionHint")}</FieldDescription>
            {select("mode", options(["off", "simulate", "delete"], t))}
            {multiple(
              "filters",
              options(rules, (k) => t(k === "invite" ? "invites" : k)),
            )}
            <FieldDescription>{t("listHint")}</FieldDescription>
            {area("domains")}
            {area("words")}
          </>
        );
      case "raid":
        return (
          <>
            <FieldDescription>{t("raidHint")}</FieldDescription>
            {select("mode", options(["off", "simulate", "active"], t))}
            <FieldGroup className="grid gap-4 board:grid-cols-2">
              {["joins", "seconds", "ageHours", "minutes"].map((k) => field(k, k, "number"))}
            </FieldGroup>
            {multiple("channels", channels)}
          </>
        );
      case "events":
      case "logs":
        return (
          <>
            <FieldDescription>{t("privateHint")}</FieldDescription>
            {select("channel", privateChannels, true)}
            {kind === "events" && multiple("groups", options(groups, t))}
          </>
        );
    }
  }
  async function submit() {
    const parsed = action.safeParse(form);
    if (
      !parsed.success ||
      (kind === "reaction" &&
        (!value("role") ||
          !value("channel") ||
          !value("emoji") ||
          !(post === "existing" ? value("message") : value("title")))) ||
      (["welcome", "farewell"].includes(kind) && value("channel") && !value("text").trim())
    ) {
      report("invalid");
      return;
    }
    wait(true);
    const controller = new AbortController();
    pending.current = controller;
    try {
      const body = parsed.data;
      if (
        file &&
        !demo &&
        (body.kind === "welcome" || body.kind === "farewell" || body.kind === "card")
      ) {
        if (body.kind !== "card" && !body.channel) {
          report("invalid");
          return;
        }
        body.image = await uploadImage(
          data.server.id,
          body.kind,
          body.revision,
          file,
          AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
        );
      }
      if (controller.signal.aborted) return;
      const next = await save(body);
      if (next.ok) {
        const latest =
          kind === "card" || kind === "language"
            ? next.data.personal[kind]
            : next.data.admin?.settings[kind];
        if (latest) set(latest);
        if (!demo) clearFile();
      }
      report(next.ok ? (demo ? "demoSaved" : "saved") : next.error);
    } catch (error) {
      const key = error instanceof Error ? error.message : "";
      report(["limited", "invalid", "conflict", "denied"].includes(key) ? key : "unavailable");
    } finally {
      pending.current = null;
      wait(false);
    }
  }
  return (
    <Card className="min-w-0 wrap-anywhere p-4 board:p-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <FieldSet disabled={busy} className="min-w-0 gap-5">
          {content()}
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" disabled={busy} type="submit">
              {busy && <Spinner />}
              {t(kind === "reaction" ? "newReaction" : "save")}
            </Button>
            {notice && (
              <Alert role="status" className="w-fit">
                <AlertDescription>{t(notice)}</AlertDescription>
              </Alert>
            )}
          </div>
        </FieldSet>
      </form>
    </Card>
  );
}
