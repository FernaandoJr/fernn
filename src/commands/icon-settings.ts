import { ButtonStyle, PermissionFlagsBits as P, type Guild } from "discord.js";
import {
  intervals,
  maxIcons,
  type Icon,
  type IconState,
  type Rotation,
  type IconStore,
} from "../database/icons.ts";
import { animated, prepareIcon } from "../discord/icon-images.ts";
import { advance, rotate, schedule } from "../discord/icon-rotation.ts";
import { bannerName, type BannerUpload } from "../discord/banners.ts";
import { i18n, type Language } from "../i18n/index.ts";
import { buttons, button, selection, type Card, type Row } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";
import { safe } from "./details.ts";

export function iconPanel(
  guild: Guild,
  lng: Language,
  store: IconStore | undefined,
  snapshot: Rotation | undefined,
  home: (fresh?: Rotation) => Panel,
  notice?: string,
): Panel {
  const title = i18n.t("iconLibrary", { lng });
  const back = i18n.t("reactionBack", { lng });
  const permission = P.ManageGuild;
  const backRow = (prefix: string) => buttons(button(prefix + "nav-back", back));
  if (!store || !snapshot)
    return {
      permission,
      pages: [{ tone: "warning", title, label: title, body: i18n.t("dbRequired", { lng }) }],
      rows: (p) => [backRow(p)],
      navigate: (a) => (a === "nav-back" ? home() : undefined),
    };
  const db = store;
  const row = snapshot;
  const { state, dueAt } = row;
  const { items, original } = state;
  const current = items.find((item) => item.id === state.current);
  const start = i18n.t("iconStart", { lng });
  const pause = i18n.t("iconPause", { lng });
  const next = i18n.t("iconNext", { lng });
  const remove = i18n.t("iconRemove", { lng });
  const restore = i18n.t("restoreIcon", { lng });
  const add = i18n.t("iconAdd", { lng });
  const timing = i18n.t("iconTiming", { lng });
  const failed = i18n.t("iconFailed", { lng });
  const canChange = () => guild.members.me?.permissions.has(permission);
  const interval = (hours: number, random: boolean) =>
    (random ? i18n.t("iconShuffle", { lng }) : i18n.t("iconSequential", { lng })) +
    " · " +
    i18n.t("iconHours", { lng, hours });
  const choices = [false, true].flatMap((random) =>
    intervals.map((hours) => ({
      value: String(hours) + (random ? "r" : "s"),
      label: interval(hours, random),
      random,
      hours,
    })),
  );
  const selected = choices.find((c) => c.hours === state.hours && c.random === state.random)!;
  const result = (ok: boolean): Card =>
    ok
      ? { tone: "success", body: i18n.t("settingsSaved", { lng }) }
      : { tone: "warning", body: i18n.t("settingsConflict", { lng }) };

  function preview(icon?: Icon, bytes?: Buffer) {
    if (!icon) return {};
    const image = "attachment://icon." + icon.format;
    return bytes ? { image, file: bytes } : { image, loadFile: () => db.file(guild.id, icon.id) };
  }
  function review(
    label: string,
    body: string,
    save: NonNullable<Panel["save"]>,
    icon?: Icon,
    bytes?: Buffer,
  ): Panel {
    return {
      permission,
      pages: [
        {
          title: label,
          label,
          tone: "warning",
          body: (icon ? "**" + safe(icon.name) + "**\n" : "") + body,
          ...preview(icon, bytes),
        },
      ],
      save,
      afterSave: async () =>
        iconPanel(guild, lng, db, await db.read(guild.id), home, i18n.t("settingsSaved", { lng })),
      rows: (p) => [backRow(p)],
      navigate: (a) => (a === "nav-back" ? gallery() : undefined),
    };
  }
  const save =
    (updated: IconState, due: Date | null, change?: { id: string; bytes: Buffer | null }) =>
    async () =>
      result(!!(await db.write(row, updated, due, change)));

  async function upload(name: string, file: BannerUpload) {
    const prepared = await prepareIcon(file).catch(() => undefined);
    if (!prepared) return i18n.t("iconInvalid", { lng });
    const { bytes, id, format } = prepared;
    if (format === "gif" && !animated(guild)) return i18n.t("iconAnimated", { lng });
    if (items.some((item) => item.id === id)) return i18n.t("iconDuplicate", { lng });
    const icon = { id, name, format };
    const remaining = state.remaining.length ? [...state.remaining, id] : [];
    return review(
      add,
      i18n.t("iconAddReview", { lng }),
      save({ ...state, items: [...items, icon], remaining }, dueAt, { id, bytes }),
      icon,
      bytes,
    );
  }
  function apply(mode: "restore" | "next" | "start") {
    if (!canChange()) return i18n.t("iconManage", { lng });
    const restoring = mode === "restore";
    const planned = restoring ? undefined : advance(state);
    const icon = restoring
      ? original && original !== "none"
        ? { id: "original", name: restore, format: original }
        : undefined
      : items.find((item) => item.id === planned?.current);
    if (icon?.format === "gif" && !animated(guild)) return i18n.t("iconAnimated", { lng });
    const body = restoring
      ? original === "none"
        ? i18n.t("iconClearReview", { lng })
        : i18n.t("iconRestoreReview", { lng })
      : i18n.t("iconApplyReview", { lng }) + (mode === "start" ? "\n" + selected.label : "");
    return review(
      restoring ? restore : mode === "start" ? start : next,
      body,
      async (_, interaction) => {
        if (!canChange()) return { tone: "warning", body: i18n.t("iconManage", { lng }) };
        const status = await rotate(db, guild, row, mode, interaction.user.id, planned);
        return status === "failed" ? { tone: "error", body: failed } : result(status === "ok");
      },
      icon,
    );
  }
  function gallery(icon: Icon | undefined = current ?? items[0]): Panel {
    const body = [
      notice && "✓ " + notice,
      "**" + items.length + " / " + maxIcons + "** · " + selected.label,
      dueAt
        ? i18n.t("iconRunning", { lng, when: "<t:" + Math.floor(dueAt.getTime() / 1000) + ":R>" })
        : i18n.t("iconRotation", { lng }) + " · " + i18n.t("off", { lng }),
      current && i18n.t("iconCurrent", { lng }) + " · " + safe(current.name),
      state.failed && failed,
      !canChange() && i18n.t("iconManage", { lng }),
      items.length < 2 && i18n.t("iconGuide", { lng }),
      icon && "**" + (items.indexOf(icon) + 1) + " · " + safe(icon.name) + "**",
    ]
      .filter(Boolean)
      .join("\n");
    const panel: Panel = {
      permission,
      pages: [
        { title, label: title, tone: state.failed ? "warning" : "info", body, ...preview(icon) },
      ],
      rows(prefix) {
        const rows: Row[] = [];
        if (icon)
          rows.push(
            selection(
              prefix + "nav-icon",
              i18n.t("iconView", { lng }),
              items.map((item, i) => ({ label: i + 1 + " · " + item.name, value: item.id })),
              icon.id,
            ),
          );
        rows.push(
          selection(
            prefix + "nav-time",
            timing,
            choices.map(({ label, value }) => ({ label, value })),
            selected.value,
          ),
        );
        const controls = backRow(prefix);
        if (dueAt) controls.addComponents(button(prefix + "nav-pause", pause));
        else if (items.length >= 2)
          controls.addComponents(button(prefix + "nav-start", start, ButtonStyle.Success));
        if (icon)
          controls.addComponents(
            button(prefix + "nav-next", next),
            button(prefix + "nav-delete", remove, ButtonStyle.Danger),
          );
        if (original) controls.addComponents(button(prefix + "nav-restore", restore));
        rows.push(controls);
        return rows;
      },
      navigate(action, values, fields, file) {
        if (values.length === 1) {
          if (action === "nav-icon") {
            const item = items.find((item) => item.id === values[0]);
            return item ? gallery(item) : undefined;
          }
          if (action === "nav-time") {
            const option = choices.find((c) => c.value === values[0]);
            if (!option) return;
            const { random, hours, label } = option;
            const updated = {
              ...state,
              hours,
              random,
              remaining: random === state.random ? state.remaining : [],
            };
            return review(
              timing,
              selected.label + " → " + label,
              save(updated, dueAt ? schedule(updated) : null),
            );
          }
        }
        if (values.length) return;
        if (action === "nav-back") return home(row);
        if (action === "submit" && items.length < maxIcons) {
          if (!file || !bannerName(file)) return i18n.t("invalidBanner", { lng });
          return upload(fields.get("name")!.replaceAll(/\s+/g, " "), file);
        }
        if (action === "nav-delete" && icon) {
          const keep = items.filter((item) => item.id !== icon.id);
          return review(
            remove,
            i18n.t("iconRemoveReview", { lng }),
            save(
              {
                ...state,
                items: keep,
                current: state.current === icon.id ? null : state.current,
                remaining: state.remaining.filter((id) => id !== icon.id),
              },
              keep.length < 2 ? null : dueAt,
              { id: icon.id, bytes: null },
            ),
            icon,
          );
        }
        if (action === "nav-pause" && dueAt)
          return review(pause, i18n.t("iconPauseReview", { lng }), save(state, null));
        if (action === "nav-start" && !dueAt && items.length >= 2) return apply("start");
        if (action === "nav-next" && icon) return apply("next");
        if (action === "nav-restore" && original) return apply("restore");
      },
    };
    if (items.length < maxIcons)
      panel.form = {
        title: add,
        button: add,
        fields: [{ key: "name", label: i18n.t("iconName", { lng }), max: 40 }],
        upload: {
          key: "image",
          label: title,
          description: i18n.t("iconFormats", { lng }),
          required: true,
        },
      };
    return panel;
  }
  return gallery();
}
