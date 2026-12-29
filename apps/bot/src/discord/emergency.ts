import {
  ChannelType,
  Events,
  PermissionFlagsBits as P,
  RESTJSONErrorCodes,
  type Client,
  type Guild,
  type GuildMember,
} from "discord.js";
import type { Incident, RaidLock, RaidStore } from "../database/raids.ts";
import type { Services } from "../database/session.ts";
import { i18n, serverLanguage } from "../i18n/index.ts";
import { failure, log, type Log } from "../log.ts";
import { privateChannel, record } from "./audit.ts";

// Serializar também o bloqueio manual para não desfazer uma decisão da moderação.
const changes = new WeakMap<Guild, Promise<unknown>>();
export async function exclusive<T>(guild: Guild, action: () => Promise<T>) {
  const prior = changes.get(guild) ?? Promise.resolve();
  const task = prior.then(action, action);
  changes.set(guild, task);
  try {
    return await task;
  } finally {
    if (changes.get(guild) === task) changes.delete(guild);
  }
}

export function canLock(guild: Guild, id: string, actor?: GuildMember) {
  const channel = guild.channels.cache.get(id);
  const me = guild.members.me;
  const required = P.ManageRoles | P.ViewChannel;
  return !!(
    channel?.type === ChannelType.GuildText &&
    me &&
    channel.permissionsFor(me)?.has(required) &&
    (!actor || channel.permissionsFor(actor)?.has(required))
  );
}
const mentions = (ids: string[]) => ids.map((id) => "<#" + id + ">").join(" ");
export async function alert(services: Services, guild: Guild, body: string, actor?: string) {
  await record(services, guild, "moderation", { action: "raid", actor, body }).catch(
    (err: unknown) => log("raid.alert_failed", failure(err)),
  );
}

export function beginEmergency(
  services: Services,
  guild: Guild,
  revision: number,
  actor?: GuildMember,
) {
  return exclusive(guild, async () => {
    const store = services.raids;
    const snapshot = await services.automation?.read(guild.id, true);
    const config = snapshot?.automation.raid;
    if (
      !store ||
      !snapshot ||
      snapshot.revision !== revision ||
      config?.mode !== "active" ||
      !config.channels.length ||
      !snapshot.logChannelId ||
      !privateChannel(guild, snapshot.logChannelId)
    )
      return;
    const lng = serverLanguage(guild.id);
    const reason = i18n.t("raidStart", { lng }) + (actor ? " · " + actor.id : "");
    const row = await store.open(guild.id, new Date(Date.now() + config.minutes * 60000));
    if (!row) return;
    const applied: string[] = [];
    const missed: string[] = [];
    for (const id of config.channels) {
      if (id === snapshot.logChannelId || Date.now() >= row.until.getTime()) {
        missed.push(id);
        continue;
      }
      try {
        const channel = await guild.channels.fetch(id, { force: true });
        if (
          channel?.type !== ChannelType.GuildText ||
          !canLock(guild, id, actor) ||
          (await services.moderation?.locked(guild.id, id))
        ) {
          missed.push(id);
          continue;
        }
        const old = channel.permissionOverwrites.cache.get(guild.id);
        if (old?.deny.has(P.SendMessages)) {
          missed.push(id);
          continue;
        }
        const previous: RaidLock["previous"] = !old
          ? "absent"
          : old.allow.has(P.SendMessages)
            ? "allow"
            : "inherit";
        // Persistir antes da requisição. Uma falha de rede pode ocorrer depois de o Discord aceitar a alteração.
        const pending = { ...row, locks: [...row.locks, { channel: id, previous }] };
        if (!(await store.save(pending))) break;
        row.locks = pending.locks;
        try {
          await channel.permissionOverwrites.edit(guild.id, { SendMessages: false }, { reason });
          applied.push(id);
        } catch (error) {
          if (
            error instanceof Error &&
            "status" in error &&
            typeof error.status === "number" &&
            error.status >= 400 &&
            error.status < 500
          ) {
            row.locks.pop();
            await store.save(row);
          }
          throw error;
        }
      } catch (error) {
        missed.push(id);
        log("raid.lock_failed", failure(error));
      }
    }
    if (!row.locks.length) await store.close(row);
    await alert(
      services,
      guild,
      [
        reason,
        applied.length &&
          i18n.t("raidLocked", {
            lng,
            channels: mentions(applied),
            when: "<t:" + Math.floor(row.until.getTime() / 1000) + ":R>",
          }),
        missed.length && i18n.t("raidSkipped", { lng, channels: mentions(missed) }),
      ]
        .filter(Boolean)
        .join("\n"),
      actor?.id,
    );
    return applied.length;
  });
}

async function restore(guild: Guild, lock: RaidLock, services: Services, reason: string) {
  const id = lock.channel;
  const channel = await guild.channels.fetch(id, { force: true });
  if (!channel || channel.type !== ChannelType.GuildText) return;
  const overwrite = channel.permissionOverwrites.cache.get(guild.id);
  if (!overwrite?.deny.has(P.SendMessages) || (await services.moderation?.locked(guild.id, id)))
    return;
  if (
    lock.previous === "absent" &&
    overwrite.allow.bitfield === 0n &&
    overwrite.deny.bitfield === P.SendMessages
  ) {
    await channel.permissionOverwrites.delete(guild.id, reason);
  } else {
    await channel.permissionOverwrites.edit(
      guild.id,
      { SendMessages: lock.previous === "allow" ? true : null },
      { reason },
    );
  }
}
async function finish(
  services: Services,
  guild: Guild,
  store: RaidStore,
  row: Incident,
  actor?: string,
) {
  const lng = serverLanguage(guild.id);
  const reason = i18n.t("raidStop", { lng }) + (actor ? " · " + actor : "");
  const retry: RaidLock[] = [];
  const first = !row.retryAt;
  for (const lock of row.locks) {
    try {
      await restore(guild, lock, services, reason);
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === RESTJSONErrorCodes.UnknownChannel
      )
        continue;
      retry.push(lock);
      log("raid.restore_failed", failure(error));
    }
  }
  if (retry.length) {
    await store.save({
      ...row,
      locks: retry,
      until: new Date(),
      retryAt: new Date(Date.now() + 60000),
    });
    if (first || actor)
      await alert(
        services,
        guild,
        i18n.t("raidRetry", { lng, channels: mentions(retry.map((l) => l.channel)) }),
        actor,
      );
    return false;
  }
  if (await store.close(row))
    await alert(
      services,
      guild,
      i18n.t("raidEnded", { lng }) + (actor ? " · <@" + actor + ">" : ""),
      actor,
    );
  return true;
}
export function endEmergency(services: Services, guild: Guild, id: string, actor?: string) {
  return exclusive(guild, async () => {
    const store = services.raids;
    const row = await store?.get(guild.id);
    if (!store || !row || row.id !== id || (!actor && row.until.getTime() > Date.now())) return;
    return finish(services, guild, store, row, actor);
  });
}

export function recoverEmergencies(client: Client, services: Services, logger: Log) {
  let running: Promise<void> | undefined;
  let closed = false;
  async function scan() {
    for (const row of (await services.raids?.due()) ?? []) {
      if (closed) return;
      const guild = client.guilds.cache.get(row.guildId);
      if (!guild?.available) continue;
      await endEmergency(services, guild, row.id).catch((e: unknown) =>
        logger("raid.recovery_failed", failure(e)),
      );
    }
  }
  function run() {
    if (closed || running || !client.isReady()) return;
    running = scan()
      .catch((e: unknown) => logger("raid.scan_failed", failure(e)))
      .finally(() => {
        running = undefined;
      });
  }
  client.once(Events.ClientReady, run);
  const timer = setInterval(run, 15000).unref();
  return async () => {
    closed = true;
    clearInterval(timer);
    client.off(Events.ClientReady, run);
    await running;
  };
}
