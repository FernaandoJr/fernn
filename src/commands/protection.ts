import { required } from "../discord/policy.ts";
import {
  ActionRowBuilder,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  PermissionFlagsBits as P,
  type Guild,
} from "discord.js";
import type { Snapshot } from "../database/automation.ts";
import type { Services } from "../database/session.ts";
import { privateChannel } from "../discord/audit.ts";
import {
  bounds,
  defaults,
  filterNames,
  filters,
  inspectText,
  parseList,
  traffic,
  usesContent,
  type Filter,
  type Limit,
  type Protection,
} from "../discord/filters.ts";
import { i18n, type Language } from "../i18n/index.ts";
import { button, buttons, selection, type Row } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";

const modes = ["off", "simulate", "delete"] as const;
const limits = Object.keys(bounds) as Limit[];
type Tab = "main" | "exceptions" | "limits" | "lists" | "test";
export function modeName(mode: Protection["mode"], lng: Language) {
  if (mode === "simulate") return i18n.t("guardSimulate", { lng });
  if (mode === "delete") return i18n.t("guardDelete", { lng });
  return i18n.t("off", { lng });
}

function examples(draft: Protection, text: string, lng: Language) {
  const count = traffic();
  const names = filterNames(lng);
  const messages = text.split(/\r?\n/).filter((line) => line.trim());
  if (messages.length > 20) return i18n.t("invalidPanelInput", { lng });
  const results = messages.map((line, i) => {
    const hits = count("preview", 0, draft, String(i), line, false) ?? [];
    const mentions = new Set([...line.matchAll(/<@(?:!|&)?(\d{17,20})>/g)].map((m) => m[1]));
    if (draft.filters.includes("mentions") && mentions.size > draft.limits.mentions)
      hits.push("mentions");
    hits.push(...inspectText(draft, line));
    return hits;
  });
  if (messages.length > 10) {
    const groups = filters.map((key) => {
      const lines = results.flatMap((hits, index) => (hits.includes(key) ? [index + 1] : []));
      return lines.length ? "**" + names[key] + "** · " + lines.join(", ") : "";
    });
    return groups.filter(Boolean).join("\n") || i18n.t("guardNoHits", { lng });
  }
  return results
    .map((hits, i) => {
      return (
        "**" +
        (i + 1) +
        "** · " +
        (hits.map((k) => names[k]).join(", ") || i18n.t("guardNoHits", { lng }))
      );
    })
    .join("\n");
}
export function protectionPanel(
  guild: Guild,
  lng: Language,
  services: Services,
  snapshot: Snapshot,
  home: () => Panel,
): Panel {
  const title = i18n.t("guardTitle", { lng });
  const back = i18n.t("reactionBack", { lng });
  const names = filterNames(lng);
  const headings = {
    main: title,
    limits: i18n.t("guardLimits", { lng }),
    lists: i18n.t("guardLists", { lng }),
    exceptions: i18n.t("guardExceptions", { lng }),
    test: i18n.t("guardTest", { lng }),
  };
  const hint = i18n.t("guardListHint", { lng });
  const noLogs = i18n.t("guardNoLogs", { lng });
  const noContent = i18n.t("guardContent", { lng });
  const hasLog = () => snapshot.logChannelId && privateChannel(guild, snapshot.logChannelId);
  const original = snapshot.automation.protection ?? defaults();
  const invalid = i18n.t("invalidPanelInput", { lng });
  function warning(draft: Protection) {
    if (draft.mode === "off") return;
    if (!draft.filters.length) return i18n.t("guardChoose", { lng });
    if (!services.messageContent && draft.filters.some(usesContent)) return noContent;
    if (
      (draft.filters.includes("words") && !draft.words.length) ||
      (draft.filters.includes("domains") && !draft.domains.length)
    )
      return i18n.t("guardListMissing", { lng });
    if (draft.mode === "simulate" && !hasLog()) return noLogs;
  }
  function view(draft: Protection, tab: Tab = "main", report = ""): Panel {
    const label = headings[tab];
    const dirty = JSON.stringify(original) !== JSON.stringify(draft);
    const mode = modeName(draft.mode, lng);
    const issue = warning(draft);
    const detail = (k: Filter) =>
      names[k] +
      (Object.hasOwn(bounds, k)
        ? " · " + draft.limits[k as Limit]
        : k === "words" || k === "domains"
          ? " · " + draft[k].length
          : "");
    const summary = draft.filters.map(detail).join("  •  ");
    const exceptions = [
      ...draft.users.map((id) => "<@" + id + ">"),
      ...draft.roles.map((id) => "<@&" + id + ">"),
      ...draft.channels.map((id) => "<#" + id + ">"),
    ].join(" ");
    const progression = snapshot.automation.progression;
    const reset = progression && progression.mode !== "off" && draft.mode !== original.mode;
    const overview = [
      reset && i18n.t("centerReset", { lng }),
      "**" + mode + "**",
      summary,
      exceptions && headings.exceptions + " · " + exceptions,
      draft.mode === "delete" && i18n.t("guardDestructive", { lng }),
      i18n.t("guardInfo", { lng }),
      hasLog() ? i18n.t("logSettings", { lng }) + " · <#" + snapshot.logChannelId + ">" : noLogs,
      !services.messageContent && noContent,
      issue,
    ];
    const body =
      tab === "test"
        ? [i18n.t("guardTestHint", { lng }), summary, report].filter(Boolean).join("\n\n")
        : tab === "lists"
          ? [
              hint,
              names.words + " · " + draft.words.length,
              names.domains + " · " + draft.domains.length,
            ].join("\n")
          : tab === "limits"
            ? [i18n.t("guardLimitsHint", { lng }), ...limits.map(detail)].join("\n")
            : tab === "exceptions"
              ? [i18n.t("guardInfo", { lng }), exceptions || i18n.t("off", { lng })].join("\n")
              : [...new Set(overview.filter(Boolean))].join("\n\n");

    const panel: Panel = {
      permission: P.ManageGuild,
      pages: [
        {
          tone: tab === "main" && (issue || draft.mode === "delete") ? "warning" : "info",
          title: label,
          label,
          body,
        },
      ],
      rows(prefix) {
        const rows: Row[] = [];
        const controls = buttons(button(prefix + "nav-back", back));
        if (tab === "main") {
          rows.push(
            selection(
              prefix + "nav-mode",
              i18n.t("guardMode", { lng }),
              modes.map((value) => ({ value, label: modeName(value, lng) })),
              draft.mode,
            ),
          );
          const list = new StringSelectMenuBuilder()
            .setCustomId(prefix + "nav-filters")
            .setPlaceholder(i18n.t("guardFilters", { lng }))
            .setMinValues(0)
            .setMaxValues(filters.length)
            .addOptions(
              filters.map((value) => ({
                label: names[value],
                value,
                default: draft.filters.includes(value),
              })),
            );
          rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(list));
          for (const key of ["limits", "lists", "exceptions", "test"] as const)
            controls.addComponents(button(prefix + "nav-" + key, headings[key]));
        } else if (tab === "exceptions") {
          const users = new UserSelectMenuBuilder()
            .setCustomId(prefix + "nav-person")
            .setPlaceholder(i18n.t("guardUsers", { lng }))
            .setMinValues(0)
            .setMaxValues(10);
          const roles = new RoleSelectMenuBuilder()
            .setCustomId(prefix + "nav-roles")
            .setPlaceholder(i18n.t("guardRoles", { lng }))
            .setMinValues(0)
            .setMaxValues(10);
          const channels = new ChannelSelectMenuBuilder()
            .setCustomId(prefix + "nav-channel")
            .setPlaceholder(i18n.t("guardChannels", { lng }))
            .setMinValues(0)
            .setMaxValues(10);
          if (draft.users.length) users.setDefaultUsers(...draft.users);
          const availableRoles = draft.roles.filter((id) => guild.roles.cache.has(id));
          const availableChannels = draft.channels.filter((id) => guild.channels.cache.has(id));
          if (availableRoles.length) roles.setDefaultRoles(...availableRoles);
          if (availableChannels.length) channels.setDefaultChannels(...availableChannels);
          rows.push(
            new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(users),
            new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(roles),
            new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(channels),
          );
        }
        rows.push(controls);
        return rows;
      },
      navigate(action, values, fields) {
        if (action === "nav-back") return tab === "main" ? home() : view(draft);
        if (tab === "main") {
          for (const key of ["limits", "lists", "exceptions", "test"] as const)
            if (action === "nav-" + key) return view(draft, key);
          if (action === "nav-mode" && values.length === 1) {
            const selected = modes.find((v) => v === values[0]);
            if (selected) return view({ ...draft, mode: selected });
          }
          if (
            action === "nav-filters" &&
            new Set(values).size === values.length &&
            values.every((v): v is Filter => filters.some((f) => f === v))
          )
            return view({ ...draft, filters: [...values] });
        }
        if (
          tab === "exceptions" &&
          values.length <= 10 &&
          values.every((id) => /^[1-9]\d{16,19}$/.test(id) && id !== guild.id) &&
          new Set(values).size === values.length
        ) {
          if (action === "nav-person") return view({ ...draft, users: [...values] }, tab);
          if (action === "nav-channel" && values.every((id) => guild.channels.cache.has(id)))
            return view({ ...draft, channels: [...values] }, tab);
          if (action === "nav-roles" && values.every((id) => guild.roles.cache.has(id)))
            return view({ ...draft, roles: [...values] }, tab);
        }
        if (action !== "submit") return;
        if (tab === "test") return view(draft, tab, examples(draft, fields.get("sample")!, lng));
        if (tab === "lists") {
          const words = parseList("words", fields.get("words")!);
          const domains = parseList("domains", fields.get("domains")!);
          if (
            !words ||
            !domains ||
            words.join("\n").length > 1000 ||
            domains.join("\n").length > 1000
          )
            return hint;
          return view({ ...draft, words, domains });
        }
        if (tab === "limits") {
          const updated = { ...draft.limits };
          for (const key of limits) {
            const raw = fields.get(key)!;
            const value = Number(raw);
            const [min, max] = bounds[key];
            if (!/^\d+$/.test(raw) || value < min || value > max) return invalid;
            updated[key] = value;
          }
          return view({ ...draft, limits: updated });
        }
      },
    };
    if (tab === "test")
      panel.form = {
        title: label,
        button: label,
        fields: [
          { key: "sample", label: i18n.t("guardSamples", { lng }), paragraph: true, max: 2000 },
        ],
      };
    if (tab === "limits")
      panel.form = {
        title: label,
        button: label,
        fields: limits.map((key) => ({
          key,
          label: names[key] + " (" + bounds[key].join("–") + ")",
          value: String(draft.limits[key]),
          max: 3,
        })),
      };
    if (tab === "lists")
      panel.form = {
        title: label,
        button: label,
        fields: (["words", "domains"] as const).map((key) => ({
          key,
          label: names[key],
          max: 1000,
          optional: true,
          paragraph: true,
          value: draft[key].join("\n"),
        })),
      };
    if (tab === "main" && dirty && !issue)
      panel.save = async (_, input) => {
        const problem = warning(draft);
        if (problem) return { tone: "warning", body: problem };
        if (draft.mode === "delete" && !input.memberPermissions?.has(P.ManageMessages))
          return { tone: "error", body: i18n.t("missingMemberPermissions", { lng }) };
        if (!reset && progression?.mode === "active" && draft.mode === "delete") {
          const actor = input.member;
          if (
            !actor ||
            !("guild" in actor) ||
            actor.guild.id !== guild.id ||
            actor.id !== input.user.id ||
            !actor.permissions.has(required(progression.steps))
          )
            return { tone: "error", body: i18n.t("missingMemberPermissions", { lng }) };
        }
        const saved = await services.automation?.save(guild.id, snapshot.revision, {
          ...snapshot.automation,
          protection: draft,
          ...(reset ? { progression: { ...progression, mode: "off" as const } } : {}),
        });
        return saved
          ? { tone: "success", body: i18n.t("settingsSaved", { lng }) + " · " + mode }
          : { tone: "warning", body: i18n.t("settingsConflict", { lng }) };
      };
    return panel;
  }
  return view(original);
}
