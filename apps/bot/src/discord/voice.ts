import { roomLog } from "./audit.ts";
import {
  ChannelType,
  Events,
  OverwriteType,
  PermissionFlagsBits as P,
  type Guild,
  type GuildMember,
  type VoiceChannel,
  type VoiceState,
} from "discord.js";
import type { Room } from "../database/rooms.ts";
import type { Services } from "../database/session.ts";
import { i18n, serverLanguage } from "../i18n/index.ts";
import { failure, type Log } from "../log.ts";
import type { eventManager } from "./events.ts";

const queues = new WeakMap<Guild, Promise<unknown>>();
export function inGuild<T>(guild: Guild, run: () => Promise<T>) {
  const previous = queues.get(guild);
  const task = previous ? previous.then(run, run) : Promise.resolve().then(run);
  queues.set(guild, task);
  return task.finally(() => {
    if (queues.get(guild) === task) queues.delete(guild);
  });
}
export const voicePermissions =
  P.ViewChannel | P.Connect | P.MoveMembers | P.ManageChannels | P.ManageRoles;

export function canUseHub(hub: VoiceChannel, member: GuildMember) {
  return (
    !member.user.bot && !member.pending && hub.permissionsFor(member).has(P.ViewChannel | P.Connect)
  );
}

// Copiar as permissões do canal de entrada. Alterar apenas Conectar.
function overwrites(hub: VoiceChannel, room: Room) {
  const rules = new Map(
    [...hub.permissionOverwrites.cache.values()].map((item) => [
      item.id,
      {
        id: item.id,
        type: item.type,
        allow: item.allow.bitfield,
        deny: item.deny.bitfield,
      },
    ]),
  );
  function set(id: string, allowed: boolean) {
    const rule = rules.get(id) ?? {
      id,
      type: id === hub.guild.id ? OverwriteType.Role : OverwriteType.Member,
      allow: 0n,
      deny: 0n,
    };
    rule.allow = allowed ? rule.allow | P.Connect : rule.allow & ~P.Connect;
    rule.deny = allowed ? rule.deny & ~P.Connect : rule.deny | P.Connect;
    rules.set(id, rule);
  }
  if (room.access.locked) {
    for (const value of rules.values()) value.allow &= ~P.Connect;
    set(hub.guild.id, false);
    set(hub.guild.client.user.id, true);
    set(room.ownerId, true);
    for (const id of room.access.allow) set(id, true);
  }
  for (const id of room.access.deny) set(id, false);
  return [...rules.values()].filter((r) => r.allow || r.deny);
}
export async function changeAccess(
  channel: VoiceChannel,
  hub: VoiceChannel,
  before: Room,
  next: Room,
  services: Services,
) {
  const previous = overwrites(hub, before);
  // Não substituir configurações externas feitas por um administrador.
  const live = channel.permissionOverwrites.cache;
  if (
    channel.parentId !== hub.parentId ||
    live.size !== previous.length ||
    previous.some((rule) => {
      const current = live.get(rule.id);
      return current?.allow.bitfield !== rule.allow || current.deny.bitfield !== rule.deny;
    })
  )
    return false;
  const desired = overwrites(hub, next);
  if (desired.length > 100) return false;
  await channel.permissionOverwrites.set(desired);
  let saved = false;
  try {
    saved = await services.rooms!.update(next);
    return saved;
  } finally {
    if (!saved) await channel.permissionOverwrites.set(previous);
  }
}

export function voiceEvents(events: ReturnType<typeof eventManager>, services: Services, log: Log) {
  async function reconcile(guild: Guild, room: Room) {
    if (!guild.available || room.channelId === room.hubId) return;
    const channel = guild.channels.cache.get(room.channelId);
    if (channel?.type !== ChannelType.GuildVoice) {
      await services.rooms?.remove(guild.id, room.channelId);
      return;
    }
    if (
      !channel.members.size &&
      !guild.voiceStates.cache.some((state) => state.channelId === channel.id)
    ) {
      await channel.delete();
      roomLog(services, guild, "roomDelete", channel.id, room.ownerId);
      await services.rooms?.remove(guild.id, channel.id);
      return;
    }
    if (channel.members.has(room.ownerId)) return;
    const next = channel.members.find((item) => !item.user.bot && !item.pending);
    if (!next) return;
    const changed = {
      ...room,
      ownerId: next.id,
      access: {
        ...room.access,
        allow: room.access.allow.filter((id) => id !== next.id),
        deny: room.access.deny.filter((id) => id !== next.id),
      },
    };
    const hub = guild.channels.cache.get(room.hubId);
    if (room.access.locked && hub?.type === ChannelType.GuildVoice && canUseHub(hub, next)) {
      if (!(await changeAccess(channel, hub, room, changed, services)))
        return log("voice.permissions_changed");
    } else if (!(await services.rooms?.update(changed))) return;
    roomLog(services, guild, "roomTransfer", channel.id, next.id, room.ownerId);
  }

  async function create(state: VoiceState, hub: VoiceChannel) {
    const { guild, member } = state;
    const store = services.rooms;
    const me = guild.members.me;
    if (
      !member ||
      !store ||
      !me ||
      !canUseHub(hub, member) ||
      !hub.permissionsFor(me).has(voicePermissions) ||
      member.voice.channelId !== hub.id
    )
      return;
    if (await store.get(guild.id, hub.id)) return;
    const owned = (await store.list(guild.id)).find((room) => room.ownerId === member.id);
    const existing = owned && guild.channels.cache.get(owned.channelId);
    if (existing?.type === ChannelType.GuildVoice) {
      if (member.voice.channelId === hub.id) await member.voice.setChannel(existing);
      return;
    }
    const name = i18n
      .t("roomName", { lng: serverLanguage(guild.id), name: member.displayName })
      .slice(0, 100);
    const channel = await hub.clone({ name, userLimit: 0 });
    const room: Room = {
      guildId: guild.id,
      ownerId: member.id,
      channelId: channel.id,
      hubId: hub.id,
      access: { locked: false, allow: [], deny: [] },
    };
    try {
      await store.add(room);
      if (member.voice.channelId !== hub.id) {
        await reconcile(guild, room);
        return;
      }
      await member.voice.setChannel(channel);
      roomLog(services, guild, "roomCreate", channel.id, member.id);
    } catch (error) {
      if (
        !channel.members.size &&
        !guild.voiceStates.cache.some((item) => item.channelId === channel.id)
      ) {
        await channel.delete();
        await store.remove(guild.id, channel.id);
      }
      throw error;
    }
  }

  events.listen(Events.VoiceStateUpdate, (before, after) => {
    if (before.channelId === after.channelId || !services.rooms) return;
    const { guild } = after;
    return inGuild(guild, async () => {
      if (!guild.available) return;
      if (before.channelId) {
        const room = await services.rooms?.get(guild.id, before.channelId);
        if (room) await reconcile(guild, room);
      }
      if (!after.channelId || !after.member || after.member.user.bot) return;
      const hub = (await services.automation?.read(guild.id))?.automation.voice;
      if (hub === after.channelId && after.channel?.type === ChannelType.GuildVoice) {
        await create(after, after.channel);
      } else {
        // Uma sala ocupada só por bots pode ter ficado sem dono humano.
        const room = await services.rooms?.get(guild.id, after.channelId);
        if (room) await reconcile(guild, room);
      }
    });
  });
  events.listen(Events.ChannelDelete, async (channel) => {
    if (channel.type === ChannelType.GuildVoice && services.rooms) {
      const room = await services.rooms.get(channel.guild.id, channel.id);
      if (room) roomLog(services, channel.guild, "roomDelete", channel.id, room.ownerId);
      await services.rooms.remove(channel.guild.id, channel.id);
    }
  });
  function restore(guild: Guild) {
    return inGuild(guild, async () => {
      if (!guild.available || !services.rooms) return;
      for (const room of await services.rooms.list(guild.id)) {
        await reconcile(guild, room).catch((error: unknown) =>
          log("voice.restore_failed", failure(error)),
        );
      }
    });
  }
  events.listen(Events.ClientReady, async (client) => {
    for (const guild of client.guilds.cache.values()) await restore(guild);
  });
  events.listen(Events.GuildAvailable, restore);
}
