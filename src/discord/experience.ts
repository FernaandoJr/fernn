import { createHash } from "node:crypto";
import {
  ChannelType,
  Events,
  type Client,
  type Guild,
  type GuildMember,
  PermissionFlagsBits as P,
  type Message,
  type PartialMessage,
} from "discord.js";
import type { Services } from "../database/session.ts";
import type { Snapshot } from "../database/automation.ts";
import { failure, type Log, log as defaultLog } from "../log.ts";
import { syncLevel } from "./level-roles.ts";
import { eventManager } from "./events.ts";

import { type LevelConfig, levelOf } from "./levels.ts";
import { i18n, serverLanguage } from "../i18n/index.ts";
import { rankAvatar } from "./rank-assets.ts";

function excluded(
  cfg: LevelConfig,
  member: GuildMember,
  ...channels: (string | null | undefined)[]
) {
  return (
    cfg.ignoredRoles?.some((id) => member.roles.cache.has(id)) ||
    cfg.ignoredChannels?.some((id) => channels.includes(id))
  );
}
async function announce(
  services: Services,
  guild: Guild,
  userId: string,
  total: number,
  channelId: string,
  log: Log,
) {
  try {
    const channel = guild.channels.cache.get(channelId);
    const me = guild.members.me;
    if (
      !me ||
      channel?.type !== ChannelType.GuildText ||
      !channel.permissionsFor(me).has(P.ViewChannel | P.SendMessages | P.AttachFiles)
    )
      return;
    const member = guild.members.cache.get(userId) ?? (await guild.members.fetch(userId));
    const lng = serverLanguage(guild.id);
    const level = levelOf(total);
    const title = i18n.t("xpAdvanced", { lng, user: "<@" + userId + ">", level });
    const photo = await rankAvatar(
      member.user.displayAvatarURL({ extension: "png", forceStatic: true, size: 256 }),
    ).catch(() => null);
    const { celebrate } = await import("../ui/xp-image.ts");
    const data = await celebrate(member.user.displayName, level, lng, photo);
    const config = (await services.automation?.read(guild.id, true))?.automation.levels;
    if (!config?.enabled || config.announce !== channelId) return;
    await channel.send({
      content: title,
      allowedMentions: { parse: [] },
      files: [{ attachment: data, name: "fernn-level.png", description: title }],
    });
  } catch (error) {
    log("xp.notice_failed", failure(error));
  }
}
export function messageXp(services: Services, log: Log = defaultLog) {
  const recent = new Map<string, { time: number; digest: string }>();
  return async (message: Message | PartialMessage, snapshot: Snapshot) => {
    const cfg = snapshot.automation.levels;
    const { guild, member, author, createdTimestamp: time } = message;
    if (
      !cfg?.enabled ||
      !cfg.message ||
      !services.xp ||
      !guild ||
      !member ||
      !author ||
      author.bot ||
      member.pending ||
      message.system ||
      message.webhookId ||
      message.partial ||
      message.pinned ||
      !time ||
      Date.now() - time > 60000 ||
      message.channelId === snapshot.logChannelId ||
      message.editedTimestamp
    )
      return;
    const channel = message.channel;
    if (
      excluded(
        cfg,
        member,
        message.channelId,
        channel && "parentId" in channel ? channel.parentId : null,
        channel && "parent" in channel ? channel.parent?.parentId : null,
      )
    )
      return;
    const key = guild.id + ":" + author.id;
    const last = recent.get(key);
    if (last && time - last.time < cfg.cooldown * 1000) return;
    const content = services.messageContent
      ? message.content.normalize("NFKC").trim().toLowerCase().replaceAll(/\s+/g, " ")
      : "";
    const digest = content ? createHash("sha256").update(content).digest("base64") : "";
    if (last && digest && last.digest === digest && time - last.time < 300000) return;
    if (recent.size >= 10000) recent.delete(recent.keys().next().value!);
    recent.set(key, { time, digest });
    try {
      const result = await services.xp.credit(guild.id, author.id, snapshot.revision, {
        source: "chat",
        time,
      });
      if (result?.levelUp && cfg.announce)
        await announce(services, guild, author.id, result.total, cfg.announce, log);
    } catch (error) {
      recent.delete(key);
      throw error;
    }
  };
}

function participants(guild: Guild, cfg: LevelConfig) {
  const channels = new Map<string, string[]>();
  for (const state of guild.voiceStates.cache.values()) {
    if (
      !state.channelId ||
      state.channelId === guild.afkChannelId ||
      state.channel?.type !== ChannelType.GuildVoice ||
      !state.member ||
      state.member.user.bot ||
      state.member.pending ||
      excluded(cfg, state.member, state.channelId, state.channel.parentId) ||
      state.deaf ||
      state.suppress
    )
      continue;
    const ids = channels.get(state.channelId) ?? [];
    ids.push(state.id);
    channels.set(state.channelId, ids);
  }
  const result = new Map<string, string>();
  for (const [channel, ids] of channels)
    if (ids.length >= 2) for (const id of ids) result.set(id, channel);
  return result;
}
type Attendance = { channel: string; since: number };
export function voiceXp(services: Services, log: Log = defaultLog) {
  const settings = new WeakMap<Guild, LevelConfig>();
  const clocks = new Map<Guild, Map<string, Attendance>>();
  function changed(guild: Guild, now = Date.now()) {
    const clock = clocks.get(guild);
    if (!clock) return;
    const eligible = participants(guild, settings.get(guild)!);
    for (const [userId, state] of clock)
      if (eligible.get(userId) !== state.channel) clock.delete(userId);
    for (const [userId, channel] of eligible)
      if (!clock.has(userId)) clock.set(userId, { channel, since: now });
  }
  return {
    changed,
    reset(guild?: Guild) {
      if (guild) clocks.delete(guild);
      else clocks.clear();
    },
    async tick(guild: Guild, snapshot: Snapshot, now = Date.now()) {
      const cfg = snapshot.automation.levels;
      if (!cfg?.enabled || !cfg.voice || !guild.available) {
        clocks.delete(guild);
        return;
      }
      const previous = settings.get(guild);
      if (
        previous &&
        (JSON.stringify(previous.ignoredRoles) !== JSON.stringify(cfg.ignoredRoles) ||
          JSON.stringify(previous.ignoredChannels) !== JSON.stringify(cfg.ignoredChannels))
      )
        clocks.delete(guild);
      settings.set(guild, cfg);
      const clock = clocks.get(guild) ?? new Map<string, Attendance>();
      clocks.set(guild, clock);
      changed(guild, now);
      for (const [userId, state] of clock) {
        const elapsed = now - state.since;
        if (elapsed < 60000) continue;
        // Nunca compensar períodos offline ou com a fila parada.
        if (elapsed > 90000) {
          state.since = now;
          continue;
        }
        const result = await services.xp?.credit(guild.id, userId, snapshot.revision, {
          source: "voice",
          time: state.since + 60000,
        });
        state.since += 60000;
        if (result?.levelUp && cfg.announce)
          void announce(services, guild, userId, result.total, cfg.announce, log);
      }
    },
  };
}

export function startExperience(client: Client, services: Services, log: Log) {
  const events = eventManager(client, log);
  const voice = voiceXp(services, log);
  const checked = new WeakSet<Guild>();
  events.listen(Events.GuildMemberUpdate, (_, after) => {
    if (after.voice.channelId) voice.changed(after.guild);
  });
  events.listen(Events.VoiceStateUpdate, (_, after) => voice.changed(after.guild));
  events.listen(Events.ShardReconnecting, () => voice.reset());
  events.listen(Events.ShardDisconnect, () => voice.reset());
  events.listen(Events.ShardResume, () => {
    voice.reset();
    for (const guild of client.guilds.cache.values()) checked.delete(guild);
  });
  events.listen(Events.GuildDelete, (guild) => voice.reset(guild));
  events.listen(Events.GuildRoleDelete, async (role) => {
    await services.xp?.forget(role.guild.id, role.id);
  });
  let running: Promise<void> | undefined,
    closed = false;
  async function scan() {
    const enabled: string[] = [];
    for (const guild of client.guilds.cache.values()) {
      if (closed) return;
      if (!guild.available) {
        voice.reset(guild);
        continue;
      }
      const snapshot = await services.automation?.read(guild.id);
      if (!snapshot) continue;
      if (snapshot.automation.levels?.enabled && services.xp) {
        enabled.push(guild.id);
        // O Gateway pode ter perdido exclusões enquanto o processo estava desligado.
        if (!checked.has(guild)) {
          for (const saved of await services.xp.list(guild.id)) {
            if (!guild.roles.cache.has(saved.roleId))
              await services.xp.forget(guild.id, saved.roleId);
          }
          checked.add(guild);
        }
      } else checked.delete(guild);
      await voice.tick(guild, snapshot);
    }
    if (!enabled.length) return;
    for (const { guildId, userId } of (await services.xp?.due(enabled)) ?? []) {
      if (closed) return;
      const guild = client.guilds.cache.get(guildId);
      if (guild?.available) await syncLevel(guild, userId, services, log);
    }
  }
  function run() {
    if (!client.isReady()) {
      voice.reset();
      return;
    }
    if (closed || running) return;
    running = scan()
      .catch((error: unknown) => log("xp.scan_failed", failure(error)))
      .finally(() => {
        running = undefined;
      });
  }
  const timer = setInterval(run, 15000).unref();
  events.listen(Events.ClientReady, run, true);
  return async () => {
    closed = true;
    events.dispose();
    clearInterval(timer);
    await running;
  };
}
