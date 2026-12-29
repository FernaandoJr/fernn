import { raidEvents } from "./raid.ts";
import { protect } from "./automod.ts";
import { auditEvents } from "./audit-events.ts";
import { destination, record } from "./audit.ts";
import {
  ChannelType,
  Events,
  PermissionFlagsBits as P,
  type Guild,
  type GuildMember,
  type PartialGuildMember,
} from "discord.js";
import { assignable } from "../commands/roles.ts";

import type { Services } from "../database/session.ts";
import { defaultDepartures, type DepartureReason } from "../database/automation.ts";
import { i18n, serverLanguage } from "../i18n/index.ts";
import { profileCard } from "../ui/components.ts";
import { failure, type Log } from "../log.ts";
import { reactionEvents } from "./reactions.ts";
import { departureFilter, needsAudit } from "./departures.ts";
import { greeting, greetingSettings } from "./greetings.ts";
import type { eventManager } from "./events.ts";

function writable(guild: Guild, id: string) {
  const target = guild.channels.cache.get(id);
  const me = guild.members.me;
  if (
    me &&
    target?.type === ChannelType.GuildText &&
    target.permissionsFor(me)?.has(P.ViewChannel | P.SendMessages)
  )
    return target;
}

export function automationEvents(
  events: ReturnType<typeof eventManager>,
  services: Services,
  log: Log,
) {
  auditEvents(events, services);
  protect(events, services, log);
  raidEvents(events, services, log);
  async function automatic(member: GuildMember) {
    const { guild } = member;
    if (member.pending || member.id === guild.client.user.id) return;
    const snapshot = await services.automation?.read(guild.id);
    if (snapshot?.automation.levels?.enabled && !member.user.bot)
      await services.xp?.queue(guild.id, member.id);
    const ids = snapshot?.automation[member.user.bot ? "bots" : "humans"] ?? [];
    for (const id of ids) {
      if (member.roles.cache.has(id) || !assignable(guild, id)) continue;
      try {
        await member.roles.add(id);
      } catch (error) {
        log("automation.role_failed", failure(error));
      }
    }
  }
  reactionEvents(events, services);
  const departure = departureFilter(log);
  async function announce(member: GuildMember | PartialGuildMember, kind: "welcome" | "farewell") {
    const guild = member.guild;
    const snapshot = await services.automation?.read(guild.id);
    const spec = snapshot?.automation[kind];
    if (!spec) return;
    const target = writable(guild, spec.channel);
    const preview = greeting(guild, member.id, greetingSettings(guild.id, kind, spec));
    if (!target || !preview) return;
    const lng = serverLanguage(guild.id);
    const title = kind === "welcome" ? i18n.t("welcome", { lng }) : i18n.t("farewell", { lng });
    const stored = spec.image.startsWith("attachment://");
    const file =
      stored && guild.members.me && target.permissionsFor(guild.members.me)?.has(P.AttachFiles)
        ? await services.automation?.banner(guild.id, kind, snapshot.revision)
        : null;
    await target.send(
      profileCard({ ...preview, title, avatar: member.displayAvatarURL({ size: 256 }) }, file),
    );
  }
  events.listen(Events.GuildMemberAdd, async (member) => {
    await Promise.all([
      automatic(member),
      announce(member, "welcome"),
      record(services, member.guild, "membership", {
        action: "join",
        target: member.id,
        avatar: member.displayAvatarURL({ size: 128 }),
      }),
    ]);
  });
  events.listen(Events.GuildMemberRemove, async (member) => {
    const { guild } = member;
    const at = Date.now();
    const snapshot = await services.automation?.read(guild.id);
    const spec = snapshot?.automation.farewell;
    const reasons = spec?.reasons ?? defaultDepartures;
    const filtered = spec && needsAudit(reasons);
    if (spec && !filtered) await announce(member, "farewell");
    const dest = await destination(services, guild, "membership");
    if (!dest && !filtered) return;
    const reason: DepartureReason | undefined = await departure(member, at);
    if ((await services.automation?.read(guild.id))?.revision !== snapshot?.revision) return;
    if (filtered && reason && reasons.includes(reason)) await announce(member, "farewell");
    if (!dest) return;
    await record(
      services,
      guild,
      "membership",
      {
        action: reason ?? "unknown",
        target: member.id,
        time: at,
        avatar: member.displayAvatarURL({ size: 128 }),
      },
      dest,
    );
  });
  events.listen(Events.GuildMemberUpdate, async (before, after) => {
    if (before.pending === true && !after.pending) await automatic(after);
  });
}
