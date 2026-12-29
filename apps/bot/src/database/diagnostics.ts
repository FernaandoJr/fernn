import { ChannelType, PermissionFlagsBits as P, type Guild } from "discord.js";
import type { Diagnostics } from "@fernn/contract";
import { assignable } from "../commands/roles.ts";
import { privateChannel } from "../discord/audit.ts";
import { canLock } from "../discord/emergency.ts";
import { voicePermissions } from "../discord/voice.ts";
import { currentPreferences } from "../i18n/index.ts";
import { eventDestinations, type Snapshot } from "./automation.ts";
type Issue = Diagnostics["issues"][number];
type Area = Issue["section"];
// Use the same gateway state as event delivery without fetching each configured resource.
export function diagnose(guild: Guild, { automation: a, logChannelId }: Snapshot): Diagnostics {
  const me = guild.members.me;
  const issues: Issue[] = [];
  const checkedAt = new Date().toISOString();
  const language = currentPreferences().guilds.get(guild.id) ?? null;
  const base = { checkedAt, language, issues };
  if (!guild.available || guild.client.isReady?.() === false) return { ...base, status: "offline" };
  if (!me) return { ...base, status: "unknown" };
  function problem(section: Area, code: Issue["code"]) {
    if (!issues.some((i) => i.section === section && i.code === code))
      issues.push({ section, code });
  }
  function channel(section: Area, id: string, required: bigint, restricted = false) {
    const dest = guild.channels.cache.get(id);
    if (!dest) {
      problem(section, "channelMissing");
      return;
    }
    const rightType =
      dest.type === (section === "voice" ? ChannelType.GuildVoice : ChannelType.GuildText);
    if (
      !rightType ||
      !dest.permissionsFor(me!)?.has(P.ViewChannel | required) ||
      (restricted && !privateChannel(guild, id))
    )
      problem(section, "channelAccess");
  }
  function role(section: Area, id: string) {
    if (!guild.roles.cache.has(id)) problem(section, "roleMissing");
    else if (!assignable(guild, id)) problem(section, "roleAccess");
  }
  for (const kind of ["welcome", "farewell"] as const) {
    const config = a[kind];
    if (config) channel(kind, config.channel, P.SendMessages | (config.image ? P.AttachFiles : 0n));
  }
  for (const id of [...(a.humans ?? []), ...(a.bots ?? []), ...(a.selectable ?? [])])
    role("roles", id);
  for (const post of a.reactions ?? []) {
    channel("reaction", post.channel, P.ReadMessageHistory | P.AddReactions);
    for (const pair of post.pairs) role("reaction", pair.role);
  }
  if (a.voice) channel("voice", a.voice, voicePermissions);
  if (a.levels?.enabled && a.levels.announce)
    channel("levels", a.levels.announce, P.SendMessages | P.AttachFiles);
  if (logChannelId) channel("logs", logChannelId, P.SendMessages, true);
  for (const id of new Set(Object.values(eventDestinations(a.events))))
    if (id) channel("events", id, P.SendMessages, true);
  if (a.protection?.mode === "delete" && !me.permissions.has(P.ManageMessages))
    problem("protection", "deleteAccess");
  if (a.protection?.mode === "simulate" && (!logChannelId || !privateChannel(guild, logChannelId)))
    problem("protection", "logAccess");
  const raid = a.raid;
  if (raid && raid.mode !== "off") {
    if (
      !logChannelId ||
      !privateChannel(guild, logChannelId) ||
      raid.channels.includes(logChannelId)
    )
      problem("raid", "logAccess");
    for (const id of raid.channels) {
      channel("raid", id, P.SendMessages);
      if (raid.mode === "active" && guild.channels.cache.has(id) && !canLock(guild, id))
        problem("raid", "lockAccess");
    }
    if (raid.mode === "active" && raid.ageHours && !me.permissions.has(P.ModerateMembers))
      problem("raid", "timeoutAccess");
  }
  const ping = guild.client.ws?.ping;
  return {
    ...base,
    status: issues.length ? "attention" : "healthy",
    ...(Number.isFinite(ping) && ping >= 0 ? { ping: Math.round(ping) } : {}),
  };
}
