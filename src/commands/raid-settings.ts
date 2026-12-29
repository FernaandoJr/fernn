import {
  ActionRowBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  PermissionFlagsBits as P,
  type Guild,
} from "discord.js";
import type { RaidConfig, Snapshot } from "../database/automation.ts";
import type { Incident } from "../database/raids.ts";
import type { Services } from "../database/session.ts";
import { privateChannel } from "../discord/audit.ts";
import { beginEmergency, canLock, endEmergency, exclusive } from "../discord/emergency.ts";
import { raidDefaults } from "../discord/raid.ts";
import { i18n, type Language } from "../i18n/index.ts";
import { button, buttons, selection } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";

const modes = ["off", "simulate", "active"] as const;
const ranges = {
  joins: [3, 100],
  seconds: [5, 120],
  ageHours: [0, 720],
  minutes: [1, 60],
} as const;
const fields = Object.keys(ranges) as (keyof typeof ranges)[];
export function raidMode(mode: RaidConfig["mode"], lng: Language) {
  if (mode === "simulate") return i18n.t("guardSimulate", { lng });
  if (mode === "active") return i18n.t("raidActive", { lng });
  return i18n.t("off", { lng });
}

export function raidPanel(
  guild: Guild,
  lng: Language,
  services: Services,
  snapshot: Snapshot,
  home: () => Panel,
  incident?: Incident,
): Panel {
  const initial = snapshot.automation.raid ?? raidDefaults();
  const title = i18n.t("raidTitle", { lng });
  const start = i18n.t("raidStart", { lng });
  const stop = i18n.t("raidStop", { lng });
  const back = i18n.t("reactionBack", { lng });
  const limits = i18n.t("guardLimits", { lng });
  const invalid = i18n.t("invalidPanelInput", { lng });
  const conflict = i18n.t("settingsConflict", { lng });
  const permission = P.ManageGuild;
  const labels = {
    joins: i18n.t("raidJoins", { lng }),
    seconds: i18n.t("raidSeconds", { lng }),
    ageHours: i18n.t("raidHours", { lng }),
    minutes: i18n.t("raidMinutes", { lng }),
  };
  const channels = (ids: string[]) =>
    ids.map((id) => "<#" + id + ">").join(" ") || i18n.t("off", { lng });
  function issue(draft: RaidConfig) {
    if (draft.mode === "off") return;
    if (!services.raids || !services.automation) return i18n.t("dbRequired", { lng });
    if (!snapshot.logChannelId || !privateChannel(guild, snapshot.logChannelId))
      return i18n.t("raidLog", { lng });
    if (draft.channels.includes(snapshot.logChannelId)) return i18n.t("raidExcludeLog", { lng });
    if (draft.mode === "active") {
      if (draft.channels.some((id) => !canLock(guild, id)))
        return i18n.t("raidPermissions", { lng });
      if (draft.ageHours && !guild.members.me?.permissions.has(P.ModerateMembers))
        return i18n.t("raidModerate", { lng });
    }
  }
  function view(draft: RaidConfig, operation?: "start" | "stop"): Panel {
    const dirty =
      fields.some((k) => draft[k] !== initial[k]) ||
      draft.mode !== initial.mode ||
      draft.channels.join() !== initial.channels.join();
    const problem = issue(draft);
    const canStart =
      !dirty && !incident && draft.mode === "active" && draft.channels.length > 0 && !problem;
    const mode = raidMode(draft.mode, lng);
    const status =
      incident &&
      i18n.t("raidLocked", {
        lng,
        channels: channels(incident.locks.map((l) => l.channel)),
        when: "<t:" + Math.floor(incident.until.getTime() / 1000) + ":R>",
      });
    const details = [
      "**" + mode + "**",
      i18n.t("raidThreshold", { lng, total: draft.joins, seconds: draft.seconds }),
      labels.ageHours + " · " + (draft.ageHours || i18n.t("off", { lng })),
      labels.minutes + " · " + draft.minutes,
      i18n.t("raidChannels", { lng }) + " · " + channels(draft.channels),
      draft.mode === "active" ? i18n.t("raidWarning", { lng }) : i18n.t("raidGuide", { lng }),
      status,
      incident?.retryAt && i18n.t("raidPending", { lng }),
      problem,
    ];
    const heading = operation === "start" ? start : operation === "stop" ? stop : title;
    const panel: Panel = {
      permission,
      pages: [
        {
          label: title,
          title: heading,
          tone: operation || draft.mode === "active" || problem ? "warning" : "info",
          body:
            operation === "stop"
              ? [status, i18n.t("raidRestore", { lng })].join("\n")
              : details.filter(Boolean).join("\n"),
        },
      ],
      rows(prefix) {
        const nav = buttons(button(prefix + "nav-back", back));
        if (operation) return [nav];
        if (canStart) nav.addComponents(button(prefix + "nav-start", start, ButtonStyle.Danger));
        if (incident) nav.addComponents(button(prefix + "nav-stop", stop, ButtonStyle.Primary));
        const list = new ChannelSelectMenuBuilder()
          .setCustomId(prefix + "nav-channel")
          .setPlaceholder(i18n.t("raidChannels", { lng }))
          .setChannelTypes(ChannelType.GuildText)
          .setMinValues(0)
          .setMaxValues(5);
        const available = draft.channels.filter((id) => guild.channels.cache.has(id));
        if (available.length) list.setDefaultChannels(...available);
        return [
          selection(
            prefix + "nav-mode",
            i18n.t("guardMode", { lng }),
            modes.map((value) => ({ value, label: raidMode(value, lng) })),
            draft.mode,
          ),
          new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(list),
          nav,
        ];
      },
      navigate(action, values, submitted) {
        if (action === "nav-back") return operation ? view(draft) : home();
        if (operation) return;
        if (action === "nav-mode" && values.length === 1) {
          const selected = modes.find((m) => m === values[0]);
          if (selected) return view({ ...draft, mode: selected });
        }
        if (
          action === "nav-channel" &&
          values.length <= 5 &&
          new Set(values).size === values.length &&
          values.every((id) => guild.channels.cache.get(id)?.type === ChannelType.GuildText)
        )
          return view({ ...draft, channels: [...values] });
        if (action === "nav-start" && canStart) return view(draft, "start");
        if (action === "nav-stop" && incident) return view(draft, "stop");
        if (action === "submit") {
          const next = { ...draft };
          for (const key of fields) {
            const raw = submitted.get(key)!;
            const value = Number(raw);
            const [min, max] = ranges[key];
            if (!/^\d+$/.test(raw) || value < min || value > max) return invalid;
            next[key] = value;
          }
          return view(next);
        }
      },
    };
    if (!operation)
      panel.form = {
        title,
        button: limits,
        fields: fields.map((key) => ({
          key,
          label: labels[key] + " (" + ranges[key].join("–") + ")",
          max: 3,
          value: String(draft[key]),
        })),
      };
    if (operation || (dirty && !problem))
      panel.save = async (_, input) => {
        const actor = input.member;
        const warn = (body: string) => ({ tone: "warning" as const, body });
        if (
          !actor ||
          !("guild" in actor) ||
          actor.guild.id !== guild.id ||
          input.user.id !== actor.id
        )
          return warn(i18n.t("interactionDenied", { lng }));
        if (operation === "stop" && incident) {
          if (!actor.permissions.has(P.ManageRoles))
            return warn(i18n.t("missingMemberPermissions", { lng }));
          const ended = await endEmergency(services, guild, incident.id, actor.id);
          if (ended === undefined) return warn(conflict);
          return ended
            ? { tone: "success", body: i18n.t("raidEnded", { lng }) }
            : warn(i18n.t("raidPending", { lng }));
        }
        const problem = issue(draft);
        if (problem) return warn(problem);
        if (draft.mode === "active") {
          if (
            draft.channels.length &&
            (!actor.permissions.has(P.ManageRoles) ||
              draft.channels.some((id) => !canLock(guild, id, actor)))
          )
            return warn(i18n.t("raidPermissions", { lng }));
          if (draft.ageHours && !actor.permissions.has(P.ModerateMembers))
            return warn(i18n.t("raidModerate", { lng }));
        }
        if (operation === "start") {
          const total = await beginEmergency(services, guild, snapshot.revision, actor);
          if (total === undefined) return warn(conflict);
          return {
            tone: total === draft.channels.length ? "success" : "warning",
            body: i18n.t("raidResult", { lng, total }),
          };
        }
        const saved = await exclusive(guild, async () => {
          if (await services.raids?.get(guild.id)) return "busy";
          return services.automation?.save(guild.id, snapshot.revision, {
            ...snapshot.automation,
            raid: draft,
          });
        });
        if (saved === "busy") return warn(i18n.t("raidBusy", { lng }));
        return saved
          ? { tone: "success", body: i18n.t("settingsSaved", { lng }) + " · " + mode }
          : warn(conflict);
      };
    return panel;
  }
  return view(initial);
}
