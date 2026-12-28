import {
  AuditLogEvent,
  PermissionFlagsBits as P,
  SnowflakeUtil,
  type Guild,
  type GuildAuditLogs,
  type GuildMember,
  type PartialGuildMember,
} from "discord.js";
import { departureReasons, type DepartureReason } from "../database/automation.ts";
import { failure, type Log } from "../log.ts";

export function needsAudit(reasons: readonly DepartureReason[]) {
  return !departureReasons.every((reason) => reasons.includes(reason));
}

const limit = 100;
const windowMs = 8000;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function departureFilter(log: Log) {
  const batches = new WeakMap<Guild, Promise<GuildAuditLogs | undefined>>();

  async function audit(guild: Guild, at: number) {
    // Agrupar as saídas do mesmo segundo e dar tempo para o Discord registrar a moderação.
    await pause(1000);
    batches.delete(guild);
    await pause(3000);
    try {
      const after = SnowflakeUtil.generate({ timestamp: at - windowMs }).toString();
      return await guild.fetchAuditLogs({ after, limit });
    } catch (error) {
      log("farewell.audit_failed", failure(error));
    }
  }

  return async (
    member: GuildMember | PartialGuildMember,
    reasons: readonly DepartureReason[],
    at: number,
  ) => {
    if (!needsAudit(reasons)) return true;
    const { guild } = member;
    if (!guild.members.me?.permissions.has(P.ViewAuditLog)) {
      log("farewell.audit_denied");
      return false;
    }
    const batch = batches.get(guild) ?? audit(guild, at);
    batches.set(guild, batch);
    const result = await batch;
    if (!result || guild.members.cache.has(member.id)) return false;
    // Uma página cheia pode ter omitido o registro relevante. Uma limpeza em massa não indica os IDs.
    if (result.entries.size >= limit) return false;
    const from = Math.max(at - windowMs, member.joinedTimestamp ?? 0);
    let reason: DepartureReason = "leave";
    for (const entry of result.entries.values()) {
      if (entry.createdTimestamp < from || entry.createdTimestamp > at + windowMs) continue;
      if (entry.action === AuditLogEvent.MemberPrune) return false;
      if (entry.targetId !== member.id) continue;
      if (
        entry.action === AuditLogEvent.MemberBanAdd ||
        entry.action === AuditLogEvent.MemberKick
      ) {
        if (reason !== "leave") return false;
        reason = entry.action === AuditLogEvent.MemberBanAdd ? "ban" : "kick";
      }
    }
    return reasons.includes(reason);
  };
}
