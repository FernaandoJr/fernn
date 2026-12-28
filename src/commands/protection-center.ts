import { PermissionFlagsBits as P, type Guild } from "discord.js";
import type { Snapshot } from "../database/automation.ts";
import type { Services } from "../database/session.ts";
import { defaultRetention } from "../database/audit.ts";
import { privateChannel } from "../discord/audit.ts";
import { defaults, filterNames, usesContent, type Protection } from "../discord/filters.ts";
import {
  profiles,
  preset,
  policy,
  stepName,
  steps,
  required,
  type Progression,
} from "../discord/policy.ts";
import { i18n, type Language } from "../i18n/index.ts";
import { button, buttons, selection } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";
import { modeName } from "./protection.ts";
import { raidMode } from "./raid-settings.ts";

const modes = ["off", "simulate", "active"] as const;
export function centerPanel(
  guild: Guild,
  lng: Language,
  services: Services,
  snapshot: Snapshot,
  open: (page: "home" | "raid" | "protection") => Panel,
): Panel {
  const { automation, logChannelId, revision } = snapshot;
  const original = automation.progression ?? policy();
  const base = automation.protection ?? defaults();
  const title = i18n.t("centerTitle", { lng });
  const edit = i18n.t("centerSteps", { lng });
  const stats = i18n.t("centerStats", { lng });
  const back = i18n.t("reactionBack", { lng });
  const filters = i18n.t("guardTitle", { lng });
  const raid = i18n.t("raidTitle", { lng });
  const names = filterNames(lng);
  const profileNames = {
    light: i18n.t("centerLight", { lng }),
    medium: i18n.t("centerMedium", { lng }),
    strict: i18n.t("centerStrict", { lng }),
  };
  function issue(draft: Progression, protection: Protection) {
    if (draft.mode === "off") return;
    if (!services.strikes || !services.moderation) return i18n.t("dbRequired", { lng });
    if (!logChannelId || !privateChannel(guild, logChannelId))
      return i18n.t("guardNoLogs", { lng });
    if (!protection.filters.length) return i18n.t("guardChoose", { lng });
    if (!services.messageContent && protection.filters.some(usesContent))
      return i18n.t("guardContent", { lng });
    if (draft.mode === "active" && !guild.members.me?.permissions.has(required(draft.steps)))
      return i18n.t("missingBotPermissions", { lng });
  }
  async function report(): Promise<Panel | string> {
    const days = Math.min(30, automation.events?.retentionDays ?? defaultRetention);
    const data = await services.strikes?.stats(guild.id, days);
    if (!data) return i18n.t("dbRequired", { lng });
    const rows = [filters, raid, i18n.t("raidYoung", { lng })];
    const lines = [
      "**" + i18n.t("centerRecent", { lng, days }) + "**",
      ...["automod", "raid", "young"].map(
        (action, i) =>
          rows[i] +
          " · " +
          (data.events.find((item) => item.action === action)?.total ?? 0).toLocaleString(lng),
      ),
      "",
      ...[false, true].map((simulated) => {
        const group = data.active.find((x) => x.simulated === simulated);
        const options = { lng, total: group?.total ?? 0, members: group?.members ?? 0 };
        return simulated ? i18n.t("centerTrials", options) : i18n.t("centerActive", options);
      }),
      "",
      "**" + i18n.t("centerActions", { lng, days }) + "**",
      ...(["warn", "timeout", "kick", "ban"] as const).map(
        (action) =>
          (action === "timeout" ? i18n.t("auditEventTimeout", { lng }) : stepName(action, lng)) +
          " · " +
          (data.actions.find((a) => a.action === action)?.total ?? 0).toLocaleString(lng),
      ),
    ];
    return {
      permission: P.ManageGuild,
      pages: [{ tone: "info", title: stats, label: stats, body: lines.join("\n") }],
      rows: (prefix) => [buttons(button(prefix + "nav-back", back))],
      navigate: (action) => (action === "nav-back" ? view(original, base) : undefined),
    };
  }
  function view(draft: Progression, protection: Protection, index?: number): Panel {
    const dirty = JSON.stringify([draft, protection]) !== JSON.stringify([original, base]);
    const editing = index !== undefined;
    const problem = issue(draft, protection);
    const heading = editing ? edit : title;
    const status = raidMode(draft.mode, lng);
    const summary = protection.filters
      .map(
        (key) =>
          names[key] +
          (Object.hasOwn(protection.limits, key)
            ? " · " + protection.limits[key as keyof Protection["limits"]]
            : ""),
      )
      .join("  •  ");
    const lines = [
      "**" + filters + "** · " + modeName(protection.mode, lng),
      !editing && summary,
      !editing && "**" + raid + "** · " + raidMode(automation.raid?.mode ?? "off", lng),
      "",
      "**" + edit + "** · " + status + " · " + i18n.t("centerExpiry", { lng, days: draft.days }),
      ...draft.steps.map(
        (step, i) =>
          (index === i ? "→ " : "") + (i + 1) + (i === 5 ? "+" : "") + " · " + stepName(step, lng),
      ),
      i18n.t("centerGuide", { lng }),
      !editing && i18n.t("centerPresets", { lng }),
      draft.mode === "active" && i18n.t("centerDanger", { lng }),
      problem,
    ];
    const panel: Panel = {
      permission: P.ManageGuild,
      pages: [
        {
          label: heading,
          title: heading,
          tone: problem || draft.mode === "active" ? "warning" : "info",
          body: lines.filter((x) => typeof x === "string").join("\n"),
        },
      ],
      rows(prefix) {
        const nav = buttons(button(prefix + "nav-back", back));
        if (editing)
          return [
            selection(
              prefix + "nav-index",
              edit,
              draft.steps.map((step, i) => ({
                value: String(i),
                label: i + 1 + " · " + stepName(step, lng),
              })),
              String(index),
            ),
            selection(
              prefix + "nav-step",
              i18n.t("centerChoose", { lng }),
              steps.map((step) => ({ value: String(step), label: stepName(step, lng) })),
              String(draft.steps[index]),
            ),
            nav,
          ];
        nav.addComponents(button(prefix + "nav-edit", edit));
        if (!dirty)
          nav.addComponents(
            button(prefix + "nav-report", stats),
            button(prefix + "nav-guard", filters),
            button(prefix + "nav-raid", raid),
          );
        return [
          selection(
            prefix + "nav-profile",
            i18n.t("centerProfile", { lng }),
            profiles.map((value) => ({ value, label: profileNames[value] })),
          ),
          selection(
            prefix + "nav-mode",
            i18n.t("guardMode", { lng }),
            modes.map((value) => ({ value, label: raidMode(value, lng) })),
            draft.mode,
          ),
          nav,
        ];
      },
      navigate(action, values, fields) {
        if (action === "nav-back") return editing ? view(draft, protection) : open("home");
        if (editing && action === "submit") {
          const raw = fields.get("days")!;
          if (!/^\d{1,3}$/.test(raw) || Number(raw) < 1 || Number(raw) > 365)
            return i18n.t("invalidPanelInput", { lng });
          return view({ ...draft, days: Number(raw) }, protection, index);
        }
        if (!editing) {
          if (action === "nav-edit") return view(draft, protection, 0);
          if (!dirty && action === "nav-report") return report();
          if (!dirty && action === "nav-guard") return open("protection");
          if (!dirty && action === "nav-raid") return open("raid");
        }
        if (values.length !== 1) return;
        if (!editing && action === "nav-profile") {
          const level = profiles.find((p) => p === values[0]);
          if (level) {
            const next = preset(level, base, !!services.messageContent);
            return view(next.progression, next.protection);
          }
        }
        if (!editing && action === "nav-mode") {
          const mode = modes.find((m) => m === values[0]);
          if (mode)
            return view(
              { ...draft, mode },
              { ...protection, mode: mode === "active" ? "delete" : mode },
            );
        }
        if (editing && action === "nav-index" && /^[0-5]$/.test(values[0]!))
          return view(draft, protection, Number(values[0]));
        if (editing && action === "nav-step") {
          const step = steps.find((s) => String(s) === values[0]);
          if (step !== undefined)
            return view({ ...draft, steps: draft.steps.with(index, step) }, protection, index);
        }
      },
    };
    if (editing)
      panel.form = {
        title: edit,
        button: i18n.t("centerDays", { lng }),
        fields: [
          {
            key: "days",
            label: i18n.t("centerDays", { lng }) + " (1–365)",
            value: String(draft.days),
            max: 3,
          },
        ],
      };
    if (!editing && dirty && !problem)
      panel.save = async (_, input) => {
        const problem = issue(draft, protection);
        if (problem) return { tone: "warning", body: problem };
        const actor = input.member;
        if (
          protection.mode === "delete" &&
          (!actor ||
            !("guild" in actor) ||
            actor.guild.id !== guild.id ||
            actor.id !== input.user.id ||
            !actor.permissions.has(
              draft.mode === "active" ? required(draft.steps) : P.ManageMessages,
            ))
        )
          return { tone: "error", body: i18n.t("missingMemberPermissions", { lng }) };
        const saved = await services.automation?.save(guild.id, revision, {
          ...automation,
          progression: draft,
          protection,
        });
        return saved
          ? { tone: "success", body: i18n.t("settingsSaved", { lng }) + " · " + status }
          : { tone: "warning", body: i18n.t("settingsConflict", { lng }) };
      };
    return panel;
  }
  return view(original, base);
}
