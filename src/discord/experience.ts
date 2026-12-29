import { createHash } from "node:crypto";
import {
  ChannelType,
  Events,
  type Client,
  type Guild,
  type Message,
  type PartialMessage,
} from "discord.js";
import type { Services } from "../database/session.ts";
import type { Snapshot } from "../database/automation.ts";
import { failure, type Log } from "../log.ts";
import { syncLevel } from "./level-roles.ts";
import { eventManager } from "./events.ts";

export function messageXp(services: Services) {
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
      await services.xp.credit(guild.id, author.id, snapshot.revision, { source: "chat", time });
    } catch (error) {
      recent.delete(key);
      throw error;
    }
  };
}

function participants(guild: Guild) {
  const channels = new Map<string, string[]>();
  for (const state of guild.voiceStates.cache.values()) {
    if (
      !state.channelId ||
      state.channelId === guild.afkChannelId ||
      state.channel?.type !== ChannelType.GuildVoice ||
      !state.member ||
      state.member.user.bot ||
      state.member.pending ||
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
export function voiceXp(services: Services) {
  const clocks = new Map<Guild, Map<string, Attendance>>();
  function changed(guild: Guild, now = Date.now()) {
    const clock = clocks.get(guild);
    if (!clock) return;
    const eligible = participants(guild);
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
        await services.xp?.credit(guild.id, userId, snapshot.revision, {
          source: "voice",
          time: state.since + 60000,
        });
        state.since += 60000;
      }
    },
  };
}

export function startExperience(client: Client, services: Services, log: Log) {
  const events = eventManager(client, log);
  const voice = voiceXp(services);
  const checked = new WeakSet<Guild>();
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
