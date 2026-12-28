import { roomLog } from "../discord/audit.ts";
import {
  ActionRowBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits as P,
  UserSelectMenuBuilder,
  type ChatInputCommandInteraction,
  type Guild,
  type VoiceChannel,
} from "discord.js";
import type { Snapshot } from "../database/automation.ts";
import type { Room } from "../database/rooms.ts";
import type { Services } from "../database/session.ts";
import { canUseHub, changeAccess, inGuild, voicePermissions } from "../discord/voice.ts";
import { localizedCommand } from "../i18n/discord.ts";
import { i18n, interactionLanguage, type Language } from "../i18n/index.ts";
import { button, buttons, card, type Card, type Row } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";
import { safe } from "./details.ts";

const snowflake = /^[1-9]\d{16,19}$/;
const warning = (body: string): Card => ({ tone: "warning", body });
export const roomData = localizedCommand((lng) => ({
  name: i18n.t("roomCommand", { lng }),
  description: i18n.t("roomDescription", { lng }),
})).setContexts(InteractionContextType.Guild);

export function voiceSettings(
  guild: Guild,
  lng: Language,
  services: Services,
  snapshot: Snapshot,
  home: () => Panel,
): Panel {
  const title = i18n.t("voiceRooms", { lng });
  const disabled = i18n.t("disableFeature", { lng });
  function render(id = snapshot.automation.voice, off = false): Panel {
    const panel: Panel = {
      permission: P.ManageGuild,
      pages: [
        {
          label: title,
          title,
          tone: off ? "warning" : "info",
          body: off
            ? i18n.t("voiceOff", { lng })
            : [i18n.t("voiceGuide", { lng }), id ? "<#" + id + ">" : i18n.t("off", { lng })].join(
                "\n\n",
              ),
        },
      ],
      rows(prefix) {
        const rows: Row[] = [];
        if (!off) {
          const select = new ChannelSelectMenuBuilder()
            .setChannelTypes(ChannelType.GuildVoice)
            .setPlaceholder(i18n.t("chooseHub", { lng }))
            .setCustomId(prefix + "nav-channel");
          if (id && guild.channels.cache.has(id)) select.setDefaultChannels(id);
          rows.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(select));
        }
        const actions = buttons(button(prefix + "nav-back", i18n.t("reactionBack", { lng })));
        if (snapshot.automation.voice && !off)
          actions.addComponents(button(prefix + "nav-disable", disabled));
        rows.push(actions);
        return rows;
      },
      navigate(action, values) {
        if (action === "nav-back") return home();
        if (action === "nav-disable" && snapshot.automation.voice) return render(id, true);
        if (
          action === "nav-channel" &&
          values.length === 1 &&
          values[0] &&
          snowflake.test(values[0])
        )
          return render(values[0]);
      },
    };
    if (id || off)
      panel.save = async (_, interaction) =>
        inGuild(guild, async () => {
          const next = { ...snapshot.automation };
          if (off) delete next.voice;
          else {
            const hub = guild.channels.cache.get(id!);
            const actor = interaction.member;
            const me = guild.members.me;
            if (
              !actor ||
              !("guild" in actor) ||
              actor.guild.id !== guild.id ||
              !me ||
              !services.rooms ||
              hub?.type !== ChannelType.GuildVoice ||
              hub.id === guild.afkChannelId ||
              !hub.permissionsFor(actor).has(P.ViewChannel | P.ManageChannels) ||
              !hub.permissionsFor(me).has(voicePermissions) ||
              (await services.rooms.get(guild.id, hub.id))
            )
              return warning(i18n.t("voicePermissions", { lng }));
            next.voice = hub.id;
          }
          return (await services.automation?.save(guild.id, snapshot.revision, next))
            ? { tone: "success" as const, body: i18n.t("settingsSaved", { lng }) }
            : warning(i18n.t("settingsConflict", { lng }));
        });
    return panel;
  }
  return render();
}

type Operation = "transfer" | "allow" | "block" | "remove";
type Change =
  | { action: "edit"; name: string; limit: number }
  | { action: "privacy" }
  | { action: Operation; target: string };

function controls(channel: VoiceChannel, room: Room, services: Services, lng: Language) {
  const title = i18n.t("roomControls", { lng });
  const privacy = room.access.locked ? i18n.t("unlockRoom", { lng }) : i18n.t("lockRoom", { lng });
  const edit = i18n.t("roomEdit", { lng });
  const unavailable = i18n.t("roomUnavailable", { lng });
  const actions: Record<Operation, string> = {
    transfer: i18n.t("roomTransfer", { lng }),
    allow: i18n.t("roomAllow", { lng }),
    block: i18n.t("roomBlock", { lng }),
    remove: i18n.t("roomRemove", { lng }),
  };
  const keys = Object.keys(actions) as Operation[];
  const initialName = channel.name;
  const initialLimit = channel.userLimit;
  const guild = channel.guild;
  const failed = i18n.t("roomChanged", { lng });
  const ok: Card = { tone: "success", body: i18n.t("roomSaved", { lng }) };
  async function apply(change: Change, actor: string) {
    const current = await services.rooms?.get(guild.id, channel.id);
    const live = guild.channels.cache.get(channel.id);
    const me = guild.members.me;
    if (
      !current ||
      !me ||
      current.ownerId !== actor ||
      actor !== room.ownerId ||
      live?.type !== ChannelType.GuildVoice ||
      !live.members.has(actor) ||
      !live.permissionsFor(me).has(voicePermissions) ||
      current.access.locked !== room.access.locked ||
      current.access.allow.join() !== room.access.allow.join() ||
      current.access.deny.join() !== room.access.deny.join()
    )
      return warning(failed);
    if (change.action === "edit") {
      if (live.name !== initialName || live.userLimit !== initialLimit) return warning(failed);
      await live.edit({ name: change.name, userLimit: change.limit });
      return ok;
    }
    const hub = guild.channels.cache.get(current.hubId);
    const next = structuredClone(current);
    if (change.action === "privacy") {
      next.access.locked = !current.access.locked;
      next.access.allow = [];
    } else {
      const target =
        guild.members.cache.get(change.target) ?? (await guild.members.fetch(change.target));
      if (target.user.bot || target.pending || target.id === actor || !live.members.has(actor))
        return warning(failed);
      const present = live.members.has(target.id);
      if (
        (change.action === "block" || change.action === "remove") &&
        (target.id === guild.ownerId ||
          live.permissionsFor(target).any(P.ManageChannels | P.MoveMembers | P.Administrator))
      )
        return warning(i18n.t("roomProtected", { lng }));
      if (change.action === "remove") {
        if (!present) return warning(failed);
        await target.voice.disconnect();
        return ok;
      }
      if (change.action === "transfer" && !present) return warning(failed);
      if (
        change.action !== "block" &&
        (hub?.type !== ChannelType.GuildVoice || !canUseHub(hub, target))
      )
        return warning(failed);
      if (change.action === "transfer") next.ownerId = target.id;
      next.access.allow = next.access.allow.filter((id) => id !== target.id);
      next.access.deny = next.access.deny.filter((id) => id !== target.id);
      if (change.action === "block") next.access.deny.push(target.id);
      if (change.action === "allow" && current.access.locked) next.access.allow.push(target.id);
    }
    if (
      hub?.type !== ChannelType.GuildVoice ||
      !(await changeAccess(live, hub, current, next, services))
    )
      return warning(failed);
    if (change.action === "transfer")
      roomLog(services, guild, "roomTransfer", channel.id, change.target, actor);
    if (change.action === "block") {
      const target = live.members.get(change.target);
      if (target?.voice.channelId === live.id) await target.voice.disconnect();
    }
    return ok;
  }
  function render(target?: string, change?: Change): Panel {
    const summary =
      change?.action === "edit"
        ? safe(change.name) + " · " + change.limit
        : change?.action === "privacy"
          ? privacy
          : change
            ? actions[change.action] + " · <@" + change.target + ">"
            : target
              ? "<@" + target + ">"
              : "";
    const status = room.access.locked
      ? i18n.t("roomLocked", { lng })
      : i18n.t("roomPublic", { lng });
    const panel: Panel = {
      pages: [
        {
          title,
          label: title,
          tone: change ? "warning" : "info",
          body: [
            "<#" +
              channel.id +
              "> · " +
              status +
              " · " +
              channel.members.size +
              "/" +
              (initialLimit || "∞"),
            i18n.t("roomGuide", { lng }),
            summary,
            change && i18n.t("confirmAction", { lng }),
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ],
      rows(prefix) {
        if (change) return [buttons(button(prefix + "nav-back", i18n.t("reactionBack", { lng })))];
        const users = new UserSelectMenuBuilder()
          .setCustomId(prefix + "nav-person")
          .setPlaceholder(i18n.t("roomPick", { lng }));
        if (target) users.setDefaultUsers(target);
        const rows: Row[] = [
          buttons(button(prefix + "nav-privacy", privacy, ButtonStyle.Primary)),
          new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(users),
        ];
        if (target)
          rows.push(buttons(...keys.map((key) => button(prefix + "nav-" + key, actions[key]))));
        return rows;
      },
      navigate(action, values, fields) {
        if (action === "nav-back") return render();
        if (change) return;
        if (action === "nav-privacy") return render(undefined, { action: "privacy" });
        if (
          action === "nav-person" &&
          values.length === 1 &&
          values[0] &&
          snowflake.test(values[0])
        )
          return render(values[0]);
        const op = keys.find((key) => action === "nav-" + key);
        if (target && op) return render(target, { action: op, target });
        if (action === "submit") {
          const name = fields.get("name")!;
          const limit = fields.get("limit")!;
          if (!/^\d{1,2}$/.test(limit) || /[\r\n]/.test(name))
            return i18n.t("roomInvalid", { lng });
          return render(undefined, { action: "edit", name, limit: Number(limit) });
        }
      },
      saveError: unavailable,
    };
    if (change) panel.save = (_, input) => inGuild(guild, () => apply(change, input.user.id));
    else
      panel.form = {
        title: edit,
        button: edit,
        fields: [
          { key: "name", label: i18n.t("roomLabel", { lng }), value: initialName, max: 100 },
          {
            key: "limit",
            label: i18n.t("roomLimit", { lng }),
            value: String(initialLimit),
            max: 2,
          },
        ],
      };
    return panel;
  }
  return render();
}

export async function openRoom(
  input: ChatInputCommandInteraction,
  open: (input: ChatInputCommandInteraction, spec: Panel) => Promise<void>,
  services: Services,
) {
  const lng = interactionLanguage(input);
  await input.deferReply({ flags: MessageFlags.Ephemeral });
  const channel = input.member && "voice" in input.member ? input.member.voice.channel : null;
  const room =
    channel?.type === ChannelType.GuildVoice
      ? await services.rooms?.get(channel.guild.id, channel.id)
      : undefined;
  if (channel?.type !== ChannelType.GuildVoice || !room || room.ownerId !== input.user.id) {
    await input.editReply(card(lng, warning(i18n.t("roomRequired", { lng })), new Map()));
    return;
  }
  await open(input, controls(channel, room, services, lng));
}
