import {
  ActionRowBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  PermissionFlagsBits as P,
  StringSelectMenuBuilder,
  type Guild,
} from "discord.js";
import {
  eventGroups,
  eventDestinations,
  type EventGroup,
  type Snapshot,
} from "../database/automation.ts";
import { retentionOptions, defaultRetention } from "../database/audit.ts";
import { i18n, type Language } from "../i18n/index.ts";
import type { Services } from "../database/session.ts";
import { buttons, button, selection, type Row } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";

export function eventSettings(
  guild: Guild,
  lng: Language,
  services: Services,
  snapshot: Snapshot,
  home: () => Panel,
): Panel {
  const saved = snapshot.automation.events;
  const destinations = eventDestinations(saved);
  const labels: Record<EventGroup, string> = {
    messages: i18n.t("messageEvents", { lng }),
    membership: i18n.t("membershipEvents", { lng }),
    identity: i18n.t("identityEvents", { lng }),
    structure: i18n.t("structureEvents", { lng }),
    voice: i18n.t("voiceEvents", { lng }),
  };
  const retention = i18n.t("auditRetention", { lng });
  const back = i18n.t("reactionBack", { lng });
  const title = i18n.t("eventLogs", { lng });
  const days = saved?.retentionDays ?? defaultRetention;
  const guide = i18n.t("eventGuide", { lng });
  const none = i18n.t("off", { lng });
  function view(groups: EventGroup[] = [], channel = "", off = false, period?: number): Panel {
    const changes = { ...destinations };
    for (const group of groups) {
      if (off) delete changes[group];
      else if (channel) changes[group] = channel;
    }
    const status = eventGroups.map(
      (group) =>
        "**" + labels[group] + "**  " + (changes[group] ? "<#" + changes[group] + ">" : none),
    );
    const body = period
      ? [i18n.t("auditRetentionGuide", { lng }), i18n.t("auditPeriod", { lng, days: period })]
      : [
          ...status,
          retention + " · " + i18n.t("auditPeriod", { lng, days }),
          off ? i18n.t("reviewDisabled", { lng }) : guide,
          !guild.members.me?.permissions.has(P.ViewAuditLog) && i18n.t("auditAccessHint", { lng }),
        ];
    const panel: Panel = {
      permission: P.ManageGuild,
      pages: [
        {
          title: period ? retention : title,
          label: title,
          tone: off || (period && period < days) ? "warning" : "info",
          body: body.filter(Boolean).join("\n"),
        },
      ],
      rows(prefix) {
        const rows: Row[] = [];
        if (period) {
          rows.push(
            selection(
              prefix + "nav-days",
              retention,
              retentionOptions.map((value) => ({
                value: String(value),
                label: i18n.t("auditPeriod", { lng, days: value }),
              })),
              String(period),
            ),
          );
        } else if (!off) {
          const types = new StringSelectMenuBuilder()
            .setCustomId(prefix + "nav-types")
            .setPlaceholder(i18n.t("chooseEvents", { lng }))
            .setMaxValues(eventGroups.length)
            .addOptions(
              eventGroups.map((value) => ({
                value,
                label: labels[value],
                default: groups.includes(value),
              })),
            );
          const channels = new ChannelSelectMenuBuilder()
            .setCustomId(prefix + "nav-channel")
            .setChannelTypes(ChannelType.GuildText)
            .setPlaceholder(i18n.t("chooseDestination", { lng }));
          if (channel) channels.setDefaultChannels(channel);
          rows.push(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(types),
            new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(channels),
          );
        }
        const actions = buttons(button(prefix + "nav-back", back));
        if (!period && !off) {
          actions.addComponents(button(prefix + "nav-retention", retention));
          if (groups.some((g) => destinations[g]))
            actions.addComponents(
              button(prefix + "nav-disable", i18n.t("disableFeature", { lng })),
            );
        }
        rows.push(actions);
        return rows;
      },
      navigate(action, values) {
        const value = values[0];
        if (action === "nav-back") return off || period ? view() : home();
        if (action === "nav-retention") return view([], "", false, days);
        if (
          action === "nav-days" &&
          period &&
          values.length === 1 &&
          retentionOptions.includes(Number(value))
        )
          return view([], "", false, Number(value));
        if (period || off) return;
        if (action === "nav-disable" && groups.length) return view(groups, "", true);
        if (
          action === "nav-channel" &&
          value &&
          values.length === 1 &&
          /^[1-9]\d{16,19}$/.test(value)
        )
          return view(groups, value);
        if (
          action === "nav-types" &&
          values.length &&
          new Set(values).size === values.length &&
          values.every((v): v is EventGroup => eventGroups.some((g) => g === v))
        )
          return view([...values], channel);
      },
    };
    if ((period && period !== days) || (groups.length && (channel || off)))
      panel.save = async (_, interaction) => {
        if (channel && !off) {
          const dest = guild.channels.cache.get(channel);
          const me = guild.members.me;
          const actor = interaction.member;
          const required = P.ViewChannel | P.SendMessages;
          if (
            dest?.type !== ChannelType.GuildText ||
            !me ||
            !actor ||
            !("guild" in actor) ||
            actor.guild.id !== guild.id ||
            !dest.permissionsFor(me)?.has(required) ||
            !dest.permissionsFor(actor)?.has(required)
          )
            return { tone: "warning", body: i18n.t("logDenied", { lng }) };
          if (dest.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel) !== false)
            return { tone: "warning", body: i18n.t("privateLogOnly", { lng }) };
        }
        const active = [...new Set([...groups, ...eventGroups])].filter((g) => changes[g]);
        const first = changes[active[0]!] ?? "";
        const events = {
          channel: first,
          groups: active,
          ...(active.some((g) => changes[g] !== first) ? { destinations: changes } : {}),
          ...(period || saved?.retentionDays ? { retentionDays: period ?? days } : {}),
        };
        if (
          !(await services.automation?.save(guild.id, snapshot.revision, {
            ...snapshot.automation,
            events,
          }))
        )
          return { tone: "warning", body: i18n.t("settingsConflict", { lng }) };
        if (period && period < days) await services.audit?.purge(guild.id);
        return { tone: "success", body: i18n.t("settingsSaved", { lng }) };
      };
    return panel;
  }
  return view();
}
