import {
  DiscordAPIError,
  MessageFlags,
  PermissionFlagsBits as P,
  type GuildMember,
} from "discord.js";
import type { Snapshot } from "../database/automation.ts";
import type { RecordAction } from "../database/moderation.ts";
import type { Services } from "../database/session.ts";
import { i18n, interactionLanguage, serverLanguage } from "../i18n/index.ts";
import { failure, type Log } from "../log.ts";
import { date, safe } from "../commands/details.ts";
import { privateChannel } from "./audit.ts";
import { filterNames, type Filter } from "./filters.ts";
import { required, stepName } from "./policy.ts";

function exempt(member: GuildMember) {
  return (
    member.user.bot ||
    member.id === member.guild.ownerId ||
    [
      P.ManageGuild,
      P.ManageRoles,
      P.ManageMessages,
      P.ModerateMembers,
      P.KickMembers,
      P.BanMembers,
    ].some((p) => member.permissions.has(p))
  );
}

export async function progress(
  services: Services,
  snapshot: Snapshot,
  member: GuildMember,
  id: string,
  hits: Filter[],
  removed: boolean,
  log: Log,
) {
  const { guild, id: targetId } = member;
  const { revision, logChannelId } = snapshot;
  const config = snapshot.automation.progression;
  const mode = snapshot.automation.protection?.mode;
  if (!config || config.mode === "off" || !logChannelId || exempt(member)) return;
  const lng = serverLanguage(guild.id);
  const simulated = config.mode === "simulate";
  const skipped = i18n.t("strikeSkipped", { lng });
  const store = services.moderation;
  if (
    !services.strikes ||
    !store ||
    !privateChannel(guild, logChannelId) ||
    (simulated ? mode !== "simulate" : mode !== "delete" || !removed)
  )
    return skipped;
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + config.days * 86400000);
  const guildId = guild.id;
  const total = await services.strikes.reserve(
    { id, guildId, targetId, simulated, createdAt, expiresAt },
    revision,
  );
  if (!total) return i18n.t("strikeIgnored", { lng });
  const step = config.steps[Math.min(total, config.steps.length) - 1]!;
  const info =
    i18n.t("strikeNumber", { lng, total, action: stepName(step, lng) }) +
    " · " +
    i18n.t("strikeExpires", { lng, when: date(expiresAt.getTime()) });
  if (simulated || step === "log") return info;
  const current = await guild.members.fetch({ user: targetId, force: true });
  const latest = await services.automation?.read(guildId, true);
  if (
    current.id !== targetId ||
    current.guild.id !== guildId ||
    current.joinedTimestamp !== member.joinedTimestamp ||
    exempt(current) ||
    !current.manageable ||
    latest?.revision !== revision ||
    latest.logChannelId !== logChannelId ||
    !privateChannel(guild, logChannelId) ||
    !guild.members.me?.permissions.has(required([step])) ||
    latest.automation.protection?.roles.some((role) => current.roles.cache.has(role)) ||
    (step === "kick" && !current.kickable) ||
    (step === "ban" && !current.bannable) ||
    (typeof step === "number" &&
      (!current.moderatable ||
        (current.communicationDisabledUntilTimestamp ?? 0) >= Date.now() + step * 60000))
  )
    return info + " · " + skipped;
  const labels = filterNames(lng);
  const reason =
    i18n.t("strikeNumber", { lng, total, action: stepName(step, lng) }) +
    " · " +
    hits.map((key) => labels[key]).join(", ");
  if (step !== "notice") {
    const entry: RecordAction = {
      id,
      guildId,
      moderatorId: guild.client.user.id,
      targetId,
      reason,
      detail: "automod",
      seconds: typeof step === "number" ? step * 60 : null,
      action: typeof step === "number" ? "timeout" : step,
      expiresAt: step === "warn" ? expiresAt : null,
    };
    if (!(await store.begin(entry))) return info + " · " + skipped;
    const audit = "[" + id + "] " + reason;
    let status: "done" | "failed" | "unknown" = "done";
    try {
      if (step === "kick") await current.kick(audit);
      if (step === "ban") await current.ban({ reason: audit });
      if (typeof step === "number") await current.timeout(step * 60000, audit);
    } catch (error) {
      log("automod.action_failed", { id, ...failure(error) });
      status =
        error instanceof DiscordAPIError && error.status >= 400 && error.status < 500
          ? "failed"
          : "unknown";
    }
    await store.finish(entry, status, createdAt);
    if (status !== "done")
      return (
        info +
        " · " +
        (status === "failed" ? i18n.t("caseFailed", { lng }) : i18n.t("caseUnknown", { lng }))
      );
  }
  const preferred = interactionLanguage({ user: member.user, locale: "", guildId });
  const names = filterNames(preferred);
  try {
    await current.send({
      allowedMentions: { parse: [] },
      flags: MessageFlags.SuppressEmbeds,
      content: [
        i18n.t("actionNotice", { lng: preferred, guild: safe(guild.name) }),
        i18n.t("strikeNumber", { lng: preferred, total, action: stepName(step, preferred) }),
        hits.map((key) => names[key]).join(" · "),
        i18n.t("strikeExpires", { lng: preferred, when: date(expiresAt.getTime()) }),
      ].join("\n"),
    });
  } catch {
    return info + " · " + i18n.t("dmFailed", { lng });
  }
  return info + " · " + i18n.t("actionDone", { lng });
}
