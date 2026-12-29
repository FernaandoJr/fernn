"use client";
import { Player } from "./player";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Checkbox } from "./ui/checkbox";
import { Switch } from "./ui/switch";
import { NativeSelect } from "./ui/native-select";
import { Label } from "./ui/label";
import { useState } from "react";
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
  function value(key: string) {
    const v = form[key];
    return typeof v === "string" || typeof v === "number" ? String(v) : "";
  }
  function field(key: string, label = key, type = "text") {
    return (
      <Label key={key}>
        {t(label)}
        <Input
          type={type}
          value={value(key) || (type === "color" ? "#c19bff" : "")}
          onChange={(e) => edit(key, type === "number" ? e.target.valueAsNumber : e.target.value)}
        />
      </Label>
    );
  }
  function select(key: string, list: Option[], optional = false, label = key) {
    return (
      <Label>
        {t(label)}
        <NativeSelect value={value(key)} onChange={(e) => edit(key, e.target.value || null)}>
          {optional && <option value={String()}>{t(key === "locale" ? "auto" : "off")}</option>}
          {list.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </NativeSelect>
      </Label>
    );
  }
  function check(key: string) {
    return (
      <Label className="check">
        <Switch checked={!!form[key]} onCheckedChange={(checked) => edit(key, checked)} />
        {t(key)}
      </Label>
    );
  }
  function multiple(key: string, list: Option[]) {
    const selected = form[key] as string[];
    return (
      <fieldset>
        <legend>{t(key)}</legend>
        {!list.length && <small>{t("empty")}</small>}
        {list.map((o) => (
          <Label className="check" key={o.id}>
            <Checkbox
              checked={selected.includes(o.id)}
              onCheckedChange={(checked) =>
                edit(key, checked ? [...selected, o.id] : selected.filter((id) => id !== o.id))
              }
            />
            {o.name}
          </Label>
        ))}
      </fieldset>
    );
  }
  function area(key: string) {
    return (
      <Label>
        {t(key)}
        <Textarea rows={4} value={value(key)} onChange={(e) => edit(key, e.target.value)} />
      </Label>
    );
  }
  const upload = (
    <>
      <Label>
        {t("image")}
        <Input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 1048576) {
              e.target.value = "";
              report("invalid");
              return;
            }
            const reader = new FileReader();
            wait(true);
            reader.onload = () =>
              edit(
                "image",
                typeof reader.result === "string" ? reader.result.split(",")[1] : undefined,
              );
            reader.onloadend = () => wait(false);
            reader.readAsDataURL(file);
          }}
        />
      </Label>
      <Button variant="ghost" type="button" className="link" onClick={() => edit("image", null)}>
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
              image: value("image"),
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
            className="link"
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
            <div className="tokens">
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
            <div className="box">
              <small>{t("preview")}</small>
              <p>
                {value("text")
                  .replaceAll("{user}", "@" + data.player.name)
                  .replaceAll("{server}", data.server.name)
                  .replaceAll("{memberCount}", String(data.server.members))}
              </p>
              {value("image") && (
                <img alt={t("preview")} src={"data:image/webp;base64," + value("image")} />
              )}
            </div>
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
            <div className="fields">
              {["message", "voice", "max", "daily", "cooldown"].map((key) =>
                field(key, key === "voice" ? "voiceXp" : key, "number"),
              )}
            </div>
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
              <a
                key={r.message}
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
            ))}
            <Label>
              {t("reactionMode")}
              <NativeSelect
                value={post}
                onChange={(e) => {
                  source(e.target.value);
                  edit("message", null);
                  edit("title", "");
                }}
              >
                {["newPost", "existing"].map((key) => (
                  <option key={key} value={key}>
                    {t(key)}
                  </option>
                ))}
              </NativeSelect>
            </Label>
            {select("channel", channels, true)}
            {post === "existing" ? field("message", "messageId") : field("title")}
            {field("emoji")}
            {select("role", roles, true)}
          </>
        );
      case "protection":
        return (
          <>
            <p>{t("protectionHint")}</p>
            {select("mode", options(["off", "simulate", "delete"], t))}
            {multiple(
              "filters",
              options(rules, (k) => t(k === "invite" ? "invites" : k)),
            )}
            <p>{t("listHint")}</p>
            {area("domains")}
            {area("words")}
          </>
        );
      case "raid":
        return (
          <>
            <p>{t("raidHint")}</p>
            {select("mode", options(["off", "simulate", "active"], t))}
            <div className="fields">
              {["joins", "seconds", "ageHours", "minutes"].map((k) => field(k, k, "number"))}
            </div>
            {multiple("channels", channels)}
          </>
        );
      case "events":
      case "logs":
        return (
          <>
            <p>{t("privateHint")}</p>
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
    const next = await save(parsed.data);
    wait(false);
    if (next.ok) {
      const latest =
        kind === "card" || kind === "language"
          ? next.data.personal[kind]
          : next.data.admin?.settings[kind];
      if (latest) set(latest);
    }
    report(next.ok ? (demo ? "demoSaved" : "saved") : next.error);
  }
  return (
    <form
      className="box editor"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <fieldset disabled={busy} className="formBody">
        {content()}
        <div className="row">
          <Button className="btn primary" type="submit">
            {t(kind === "reaction" ? "newReaction" : "save")}
          </Button>
          <span role="status">{notice && t(notice)}</span>
        </div>
      </fieldset>
    </form>
  );
}
