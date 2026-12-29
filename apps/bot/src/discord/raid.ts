import { Events, PermissionFlagsBits as P, type GuildMember, type Guild } from "discord.js";
import type { RaidConfig } from "../database/automation.ts";
import type { Services } from "../database/session.ts";
import { i18n, serverLanguage } from "../i18n/index.ts";
import { failure, type Log } from "../log.ts";
import { privateChannel, record } from "./audit.ts";
import { beginEmergency, alert } from "./emergency.ts";
import type { eventManager } from "./events.ts";

export function raidDefaults(): RaidConfig {
  return { mode: "off", joins: 8, seconds: 15, ageHours: 0, minutes: 5, channels: [] };
}
function exempt(member: GuildMember) {
  return (
    member.user.bot ||
    member.id === member.guild.ownerId ||
    [P.ManageGuild, P.ModerateMembers, P.ManageRoles].some((p) => member.permissions.has(p))
  );
}
async function young(
  services: Services,
  member: GuildMember,
  config: RaidConfig,
  revision: number,
  quiet: boolean,
  log: Log,
) {
  const { guild, id, joinedTimestamp } = member;
  const lng = serverLanguage(guild.id);
  const reason = i18n.t("raidYoung", { lng });
  const until = Math.min(
    member.user.createdTimestamp + config.ageHours * 3600000,
    joinedTimestamp! + config.minutes * 60000,
  );
  if (until <= Date.now()) return;
  let outcome = i18n.t("raidSimulation", { lng });
  if (config.mode === "active") {
    outcome = i18n.t("raidNoTimeout", { lng });
    try {
      const current = await guild.members.fetch({ user: id, force: true });
      if (current.joinedTimestamp !== joinedTimestamp || exempt(current)) return;
      const latest = await services.automation?.read(guild.id);
      if (
        !latest ||
        latest.revision !== revision ||
        !latest.logChannelId ||
        !privateChannel(guild, latest.logChannelId)
      )
        return;
      if (current.moderatable && !current.isCommunicationDisabled() && until > Date.now()) {
        await current.disableCommunicationUntil(until, reason);
        outcome = i18n.t("raidTimeout", { lng, when: "<t:" + Math.floor(until / 1000) + ":R>" });
      }
    } catch (error) {
      log("raid.timeout_failed", failure(error));
    }
  }
  await record(services, guild, "moderation", {
    action: "young",
    target: id,
    id: "young:" + id + ":" + joinedTimestamp,
    body: "<@" + id + "> · " + i18n.t("raidAge", { lng, hours: config.ageHours }) + "\n" + outcome,
    quiet,
  });
}
type Window = { revision: number; seen: Map<string, number>; next: number; youngNotice: number };
export function raidEvents(events: ReturnType<typeof eventManager>, services: Services, log: Log) {
  const windows = new WeakMap<Guild, Window>();
  events.listen(Events.GuildMemberAdd, async (member) => {
    const { guild, id, joinedTimestamp: at } = member;
    if (!at || exempt(member)) return;
    const snapshot = await services.automation?.read(guild.id);
    const config = snapshot?.automation.raid;
    if (
      !snapshot ||
      !config ||
      config.mode === "off" ||
      !snapshot.logChannelId ||
      !privateChannel(guild, snapshot.logChannelId)
    )
      return;
    const { revision } = snapshot;
    let bucket = windows.get(guild);
    if (!bucket || bucket.revision !== revision) {
      bucket = { revision, seen: new Map(), next: 0, youngNotice: 0 };
      windows.set(guild, bucket);
    }
    const now = Date.now();
    if (now - at >= config.seconds * 1000 || at > now + 5000) return;
    for (const [user, time] of bucket.seen)
      if (time <= now - config.seconds * 1000) bucket.seen.delete(user);
    const last = bucket.seen.get(id);
    if (last !== undefined && at <= last) return;
    if (bucket.seen.size >= 5000) bucket.seen.delete(bucket.seen.keys().next().value!);
    bucket.seen.set(id, at);
    const work: Promise<unknown>[] = [];
    if (last === undefined && bucket.seen.size >= config.joins && now >= bucket.next) {
      bucket.next = now + Math.max(config.seconds * 1000, config.minutes * 60000);
      const lng = serverLanguage(guild.id);
      const info = i18n.t("raidDetected", {
        lng,
        total: bucket.seen.size,
        seconds: config.seconds,
      });
      const simulate = config.mode === "simulate";
      work.push(
        alert(services, guild, info + (simulate ? "\n" + i18n.t("raidSimulation", { lng }) : "")),
      );
      if (!simulate && config.channels.length) work.push(beginEmergency(services, guild, revision));
    }
    if (config.ageHours && at - member.user.createdTimestamp < config.ageHours * 3600000) {
      const quiet = now < bucket.youngNotice;
      if (!quiet) bucket.youngNotice = now + 10000;
      work.push(young(services, member, config, revision, quiet, log));
    }
    await Promise.all(work);
  });
}
