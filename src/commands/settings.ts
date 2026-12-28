import { voiceSettings } from "./voice.ts";
import {
  ActionRowBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits as P,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { i18n, interactionLanguage, serverLanguage } from "../i18n/index.ts";
import type { Services } from "../database/session.ts";
import {
  defaultDepartures,
  departureReasons,
  type DepartureReason,
  eventGroups,
  type Automation,
  type EventGroup,
  type Snapshot,
} from "../database/automation.ts";
import { needsAudit } from "../discord/departures.ts";
import { bannerName, downloadBanner, type BannerUpload } from "../discord/banners.ts";
import { greetingSettings, greeting } from "../discord/greetings.ts";
import type { Panel } from "../ui/panels.ts";
import {
  button,
  buttons,
  card,
  selection,
  type Card,
  type Icons,
  type Row,
} from "../ui/components.ts";
import { languagePanel } from "./languages.ts";
import { logSettings } from "./records.ts";
import { reactionPanel } from "./reaction-settings.ts";
import { assignable } from "./roles.ts";
import { safe } from "./details.ts";

type Section = "home" | "language" | "moderation" | keyof Automation;
const idPattern = /^[1-9]\d{16,19}$/;
const isDeparture = (value: string): value is DepartureReason =>
  departureReasons.some((reason) => reason === value);
const isGroup = (value: string): value is EventGroup =>
  eventGroups.some((group) => value === group);

function dashboard(input: ChatInputCommandInteraction, services: Services, snapshot: Snapshot) {
  const lng = interactionLanguage(input);
  const guild = input.guild!;
  const sections: Record<Section, string> = {
    home: i18n.t("settingsHome", { lng }),
    language: i18n.t("serverLanguage", { lng }),
    moderation: i18n.t("moderation", { lng }),
    welcome: i18n.t("welcome", { lng }),
    farewell: i18n.t("farewell", { lng }),
    humans: i18n.t("humanRoles", { lng }),
    bots: i18n.t("botRoles", { lng }),
    selectable: i18n.t("selectableRoles", { lng }),
    voice: i18n.t("voiceRooms", { lng }),
    reactions: i18n.t("reactionRoles", { lng }),
    events: i18n.t("eventLogs", { lng }),
  };
  const groups: Record<EventGroup, string> = {
    messages: i18n.t("messageEvents", { lng }),
    membership: i18n.t("membershipEvents", { lng }),
    identity: i18n.t("identityEvents", { lng }),
    structure: i18n.t("structureEvents", { lng }),
    voice: i18n.t("voiceEvents", { lng }),
  };
  const disabled = i18n.t("off", { lng });
  const destination = (value?: string | null) => (value ? `<#${value}>` : disabled);
  const saved = snapshot.automation;
  const unavailable = i18n.t("settingsUnavailable", { lng });
  function overview() {
    const status: Record<Section, string> = {
      home: safe(guild.name),
      language: new Intl.DisplayNames([lng], { type: "language" }).of(serverLanguage(guild.id))!,
      moderation: destination(snapshot.logChannelId),
      welcome: destination(saved.welcome?.channel),
      farewell: destination(saved.farewell?.channel),
      events: destination(saved.events?.channel),
      humans: String(saved.humans?.length ?? 0),
      bots: String(saved.bots?.length ?? 0),
      selectable: String(saved.selectable?.length ?? 0),
      voice: destination(saved.voice),
      reactions: String(saved.reactions?.length ?? 0),
    };
    return (
      Object.entries(sections)
        .map(([name, label]) => `**${label}**  ${status[name as Section]}`)
        .join("\n") +
      "\n\n" +
      i18n.t("settingsGuide", { lng })
    );
  }

  function section(
    key: Section,
    draft: Automation = saved,
    modChannel = snapshot.logChannelId,
    disable = false,
    pending?: BannerUpload,
  ): Panel {
    if (key === "voice")
      return voiceSettings(guild, lng, services, snapshot, () => section("home"));
    if (key === "reactions")
      return reactionPanel(guild, lng, services, snapshot, () => section("home"));
    const title = sections[key];
    const roles = key === "humans" || key === "bots" || key === "selectable";
    const greetings = key === "welcome" || key === "farewell";
    const ids = roles ? (draft[key] ?? []) : [];
    const message = greetings ? greetingSettings(guild.id, key, draft[key]) : undefined;
    const reasons = message?.reasons ?? defaultDepartures;
    const filtered = key === "farewell" && needsAudit(reasons);
    const auditWarning = i18n.t("farewellAuditPermission", { lng });
    const event = draft.events ?? { channel: "", groups: [...eventGroups] };
    const channel =
      key === "moderation" ? modChannel : key === "events" ? event.channel : message?.channel;
    const off = disable ? i18n.t("reviewDisabled", { lng }) : "";
    const roleHint =
      key === "selectable"
        ? i18n.t("selectableHint", { lng, command: "/" + i18n.t("rolesCommand", { lng }) })
        : i18n.t("autoRoleHint", { lng });
    function rows(prefix: string): Row[] {
      const result: Row[] = [
        selection(
          prefix + "nav-page",
          i18n.t("selectSection", { lng }),
          Object.entries(sections).map(([value, label]) => ({ value, label })),
          key,
        ),
      ];
      if (key === "home" || key === "language") return result;
      if (roles) {
        const menu = new RoleSelectMenuBuilder()
          .setCustomId(prefix + "nav-roles")
          .setPlaceholder(i18n.t("chooseRoles", { lng }))
          .setMaxValues(10);
        const defaults = ids.filter((id) => guild.roles.cache.has(id));
        if (defaults.length) menu.setDefaultRoles(...defaults);
        result.push(new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(menu));
      } else {
        const menu = new ChannelSelectMenuBuilder()
          .setCustomId(prefix + "nav-channel")
          .setPlaceholder(i18n.t("chooseDestination", { lng }))
          .setChannelTypes(ChannelType.GuildText);
        if (channel && guild.channels.cache.has(channel)) menu.setDefaultChannels(channel);
        result.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(menu));
        if (key === "farewell" && !disable) {
          const labels: Record<DepartureReason, string> = {
            leave: i18n.t("voluntaryLeave", { lng }),
            kick: i18n.t("memberKicked", { lng }),
            ban: i18n.t("memberBanned", { lng }),
          };
          const menu = new StringSelectMenuBuilder()
            .setCustomId(prefix + "nav-departures")
            .setPlaceholder(i18n.t("farewellWhen", { lng }))
            .setMinValues(1)
            .setMaxValues(departureReasons.length)
            .addOptions(
              departureReasons.map((value) => ({
                value,
                label: labels[value],
                default: reasons.includes(value),
              })),
            );
          result.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu));
        }
        if (key === "events") {
          const types = new StringSelectMenuBuilder()
            .setCustomId(prefix + "nav-types")
            .setPlaceholder(i18n.t("chooseEvents", { lng }))
            .setMaxValues(eventGroups.length)
            .addOptions(
              eventGroups.map((value) => ({
                value,
                label: groups[value],
                default: event.groups.includes(value),
              })),
            );
          result.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(types));
        }
      }
      const actions = buttons(button(prefix + "nav-disable", i18n.t("disableFeature", { lng })));
      if (message?.image && !disable)
        actions.addComponents(button(prefix + "nav-remove", i18n.t("removeBanner", { lng })));
      result.push(actions);
      return result;
    }

    const navigate: NonNullable<Panel["navigate"]> = (action, values, fields, upload) => {
      const value = values[0];
      if (action === "nav-page" && values.length === 1 && value && Object.hasOwn(sections, value))
        return section(value as Section);
      if (key === "home" || key === "language") return;
      if (action === "nav-disable" && !values.length)
        return section(key, draft, modChannel, true, pending);
      if (action === "nav-remove" && message?.image && !values.length)
        return section(key, { ...draft, [key]: { ...message, image: "" } });
      if (
        action === "nav-roles" &&
        roles &&
        values.length > 0 &&
        values.length <= 10 &&
        values.every((id) => idPattern.test(id)) &&
        new Set(values).size === values.length
      )
        return section(key, { ...draft, [key]: [...values] });
      if (action === "nav-channel" && values.length === 1 && value && idPattern.test(value)) {
        if (key === "moderation") return section(key, draft, value);
        if (key === "events")
          return section(key, { ...draft, events: { ...event, channel: value } });
        if (message)
          return section(
            key,
            { ...draft, [key]: { ...message, channel: value } },
            modChannel,
            false,
            pending,
          );
      }
      if (
        action === "nav-types" &&
        key === "events" &&
        values.length &&
        values.every(isGroup) &&
        new Set(values).size === values.length
      )
        return section(key, { ...draft, events: { ...event, groups: [...values] } });
      if (
        action === "nav-departures" &&
        key === "farewell" &&
        !disable &&
        message &&
        values.length &&
        values.every(isDeparture) &&
        new Set(values).size === values.length
      )
        return section(
          key,
          { ...draft, farewell: { ...message, reasons: [...values] } },
          modChannel,
          false,
          pending,
        );
      if (action === "submit" && message) {
        const name = upload && bannerName(upload);
        if (upload && !name) return i18n.t("invalidBanner", { lng });
        const edited = {
          ...message,
          text: fields.get("text")!,
          image: name ? "attachment://" + name : message.image,
        };
        if (!greeting(guild, input.user.id, edited)) return i18n.t("invalidTemplate", { lng });
        return section(key, { ...draft, [key]: edited }, modChannel, false, upload ?? pending);
      }
    };
    const common = { rows, navigate, permission: P.ManageGuild };
    if (key === "language") return { ...languagePanel(input, "guilds", services), ...common };
    if (key === "home")
      return {
        ...common,
        pages: [
          {
            tone: "info",
            title: i18n.t("serverSettings", { lng }),
            label: title,
            body: overview(),
          },
        ],
      };
    if (key === "moderation" && (disable || channel))
      return { ...logSettings(input, services, disable ? null : channel!), ...common };
    const preview = message ? greeting(guild, input.user.id, message) : undefined;
    const body =
      off ||
      (roles
        ? roleHint + "\n\n" + (ids.map((id) => `<@&${id}>`).join(" ") || disabled)
        : [
            destination(channel),
            key === "farewell" && i18n.t("farewellGuide", { lng }),
            filtered && !guild.members.me?.permissions.has(P.ViewAuditLog) && auditWarning,
            message
              ? i18n.t("greetingGuide", {
                  lng,
                  variables: "`{user}` · `{server}` · `{memberCount}`",
                })
              : key === "events"
                ? i18n.t("eventGuide", { lng })
                : i18n.t("chooseDestination", { lng }),
          ]
            .filter(Boolean)
            .join("\n\n"));
    const spec: Panel = {
      ...common,
      pages: [
        {
          tone: disable ? "warning" : "info",
          title,
          label: title,
          body,
          ...(preview && !disable
            ? {
                profile: {
                  ...preview,
                  title,
                  image: pending?.url ?? preview.image,
                  avatar:
                    input.member && "displayAvatarURL" in input.member
                      ? input.member.displayAvatarURL({ size: 256 })
                      : input.user.displayAvatarURL({ size: 256 }),
                },
              }
            : {}),
          ...(greetings && !pending && !disable && message?.image.startsWith("attachment://")
            ? {
                loadFile: async () => services.automation?.banner(guild.id, key, snapshot.revision),
              }
            : {}),
        },
      ],
      saveError: unavailable,
    };
    if (message && !disable)
      spec.form = {
        title: i18n.t("editGreeting", { lng }),
        button: i18n.t("editGreeting", { lng }),
        fields: [
          {
            key: "text",
            label: i18n.t("greetingMessage", { lng }),
            max: 1000,
            paragraph: true,
            value: message.text,
          },
        ],
        upload: {
          key: "image",
          label: i18n.t("bannerUpload", { lng }),
          description: i18n.t("bannerFormats", { lng }),
        },
      };
    if (key === "moderation") return spec;
    if (!disable && (roles ? !ids.length : !channel)) return spec;
    spec.save = async (_, button: ButtonInteraction): Promise<Card> => {
      const warning = (body: string): Card => ({ tone: "warning", body });
      const actor = button.member;
      if (!actor || !("guild" in actor) || actor.guild.id !== guild.id)
        return warning(i18n.t("interactionDenied", { lng }));
      if (roles) {
        if (!button.memberPermissions?.has(P.ManageRoles))
          return warning(i18n.t("missingMemberPermissions", { lng }));
        if (!disable && !ids.every((id) => assignable(guild, id, actor)))
          return warning(i18n.t("unsafeRole", { lng }));
      } else if (!disable) {
        const target = guild.channels.cache.get(channel!);
        const me = guild.members.me;
        if (filtered && !me?.permissions.has(P.ViewAuditLog)) return warning(auditWarning);
        const write = P.ViewChannel | P.SendMessages;
        const attachment = message?.image.startsWith("attachment://");
        if (
          attachment &&
          me &&
          target?.type === ChannelType.GuildText &&
          !target.permissionsFor(me)?.has(P.AttachFiles)
        )
          return warning(i18n.t("bannerPermissions", { lng }));
        if (
          !me ||
          target?.type !== ChannelType.GuildText ||
          !target.permissionsFor(actor)?.has(write) ||
          !target
            .permissionsFor(me)
            ?.has(write | (message?.image && !attachment ? P.EmbedLinks : 0n))
        )
          return warning(i18n.t("logDenied", { lng }));
        if (
          key === "events" &&
          target.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel) !== false
        )
          return warning(i18n.t("privateLogOnly", { lng }));
      }
      const next = { ...draft };
      if (disable) delete next[key];
      const save = services.automation?.save;
      if (!save) return warning(unavailable);
      let ok: boolean;
      if (pending && greetings && !disable) {
        const bytes = await downloadBanner(pending).catch(() => undefined);
        if (!bytes) return warning(i18n.t("bannerUnavailable", { lng }));
        ok = await save(guild.id, snapshot.revision, next, { kind: key, bytes });
      } else ok = await save(guild.id, snapshot.revision, next);
      return ok
        ? { tone: "success", body: i18n.t("settingsSaved", { lng }) }
        : warning(i18n.t("settingsConflict", { lng }));
    };
    return spec;
  }
  return section("home");
}

export async function openSettings(
  input: ChatInputCommandInteraction,
  open: (input: ChatInputCommandInteraction, spec: Panel) => Promise<void>,
  services: Services,
  icons: Icons,
) {
  const lng = interactionLanguage(input);
  await input.deferReply({ flags: MessageFlags.Ephemeral });
  const snapshot = await services.automation?.read(input.guildId!, true);
  if (!snapshot || !input.guild) {
    await input.editReply(
      card(lng, { tone: "error", body: i18n.t("settingsUnavailable", { lng }) }, icons),
    );
    return;
  }
  await open(input, dashboard(input, services, snapshot));
}
