import {
  ChannelType,
  Events,
  MessageFlags,
  PermissionFlagsBits as P,
  type Guild,
  type GuildMember,
  type PartialGuildMember,
  type Message,
  type PartialMessage,
} from "discord.js";
import { assignable } from "../commands/roles.ts";
import { safe } from "../commands/details.ts";
import type { Services } from "../database/session.ts";
import { defaultDepartures, type EventGroup } from "../database/automation.ts";
import { i18n, serverLanguage, type Language } from "../i18n/index.ts";
import { profileCard } from "../ui/components.ts";
import { failure, type Log } from "../log.ts";
import { reactionEvents } from "./reactions.ts";
import { departureFilter } from "./departures.ts";
import { greeting, greetingSettings } from "./greetings.ts";
import type { eventManager } from "./events.ts";

const user = (id: string) => `<@${id}>`;
const channel = (id: string) => `<#${id}>`;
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
  async function record(
    guild: Guild,
    group: EventGroup,
    content: (lng: Language) => string,
    source?: string,
  ) {
    const config = (await services.automation?.read(guild.id))?.automation.events;
    if (!config?.groups.includes(group) || config.channel === source) return;
    const dest = writable(guild, config.channel);
    if (!dest || dest.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel) !== false) return;
    const body = content(serverLanguage(guild.id));
    if (body)
      await dest.send({
        content: body.slice(0, 1950),
        allowedMentions: { parse: [] },
        flags: MessageFlags.SuppressEmbeds,
      });
  }
  async function automatic(member: GuildMember) {
    const { guild } = member;
    if (member.pending || member.id === guild.client.user.id) return;
    const snapshot = await services.automation?.read(guild.id);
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
  const shouldAnnounce = departureFilter(log);
  async function announce(member: GuildMember | PartialGuildMember, kind: "welcome" | "farewell") {
    const at = Date.now();
    const guild = member.guild;
    const snapshot = await services.automation?.read(guild.id);
    const spec = snapshot?.automation[kind];
    if (!spec) return;
    if (kind === "farewell") {
      if (!(await shouldAnnounce(member, spec.reasons ?? defaultDepartures, at))) return;
      if ((await services.automation?.read(guild.id))?.revision !== snapshot.revision) return;
    }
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
      record(
        member.guild,
        "membership",
        (lng) => i18n.t("memberArrived", { lng }) + " · " + user(member.id),
      ),
    ]);
  });
  events.listen(Events.GuildMemberRemove, async (member) => {
    await Promise.all([
      announce(member, "farewell"),
      record(
        member.guild,
        "membership",
        (lng) => i18n.t("memberLeft", { lng }) + " · " + user(member.id),
      ),
    ]);
  });
  events.listen(Events.GuildMemberUpdate, async (before, after) => {
    if (before.pending === true && !after.pending) await automatic(after);
    await record(after.guild, "identity", (lng) => {
      const who = user(after.id);
      if (before.partial) return i18n.t("memberUpdated", { lng }) + " · " + who;
      const lines: string[] = [];
      if (before.nickname !== after.nickname) {
        const fallback = i18n.t("noNickname", { lng });
        lines.push(
          i18n.t("nicknameChanged", { lng }) +
            " · " +
            who +
            " · " +
            safe(before.nickname ?? fallback) +
            " → " +
            safe(after.nickname ?? fallback),
        );
      }
      const changes = [
        ...before.roles.cache
          .filter((r) => !after.roles.cache.has(r.id))
          .map((role) => "- " + safe(role.name)),
        ...after.roles.cache
          .filter((r) => !before.roles.cache.has(r.id))
          .map((role) => "+ " + safe(role.name)),
      ];
      if (changes.length)
        lines.push(i18n.t("rolesChanged", { lng }) + " · " + who + " · " + changes.join(", "));
      return lines.join("\n");
    });
  });
  events.listen(Events.VoiceStateUpdate, (before, after) => {
    if (before.channelId === after.channelId) return;
    return record(after.guild, "voice", (lng) => {
      const none = i18n.t("outsideVoice", { lng });
      return (
        i18n.t("voiceEvents", { lng }) +
        " · " +
        user(after.id) +
        " · " +
        (before.channelId ? channel(before.channelId) : none) +
        " → " +
        (after.channelId ? channel(after.channelId) : none)
      );
    });
  });
  const entity = (item: { id: string; name: string }, previous?: string) =>
    " · " +
    (previous && previous !== item.name ? safe(previous) + " → " : "") +
    safe(item.name) +
    " · " +
    item.id;
  events.listen(Events.GuildRoleCreate, (role) =>
    record(role.guild, "structure", (lng) => i18n.t("roleCreated", { lng }) + entity(role)),
  );
  events.listen(Events.GuildRoleDelete, (role) =>
    record(role.guild, "structure", (lng) => i18n.t("roleDeleted", { lng }) + entity(role)),
  );
  events.listen(Events.GuildRoleUpdate, (old, role) =>
    record(
      role.guild,
      "structure",
      (lng) => i18n.t("roleUpdated", { lng }) + entity(role, old.name),
    ),
  );
  events.listen(Events.ChannelCreate, (item) =>
    record(item.guild, "structure", (lng) => i18n.t("channelCreated", { lng }) + entity(item)),
  );
  events.listen(Events.ChannelDelete, (item) => {
    if (!item.isDMBased())
      return record(
        item.guild,
        "structure",
        (lng) => i18n.t("channelDeleted", { lng }) + entity(item),
      );
  });
  events.listen(Events.ChannelUpdate, (old, item) => {
    if (!item.isDMBased() && !old.isDMBased())
      return record(
        item.guild,
        "structure",
        (lng) => i18n.t("channelUpdated", { lng }) + entity(item, old.name),
      );
  });
  function message(item: Message | PartialMessage, edited: boolean) {
    if (!item.guild || item.author?.id === item.client.user.id) return;
    // Não copiar conteúdo de canais privados nem depender do MessageContent.
    return record(
      item.guild,
      "messages",
      (lng) =>
        [
          edited ? i18n.t("messageEdited", { lng }) : i18n.t("messageDeleted", { lng }),
          channel(item.channelId),
          item.id,
          item.author && user(item.author.id),
        ]
          .filter(Boolean)
          .join(" · "),
      item.channelId,
    );
  }
  events.listen(Events.MessageDelete, (item) => message(item, false));
  events.listen(Events.MessageUpdate, (before, after) => {
    if (after.editedTimestamp && before.editedTimestamp !== after.editedTimestamp)
      return message(after, true);
  });
  events.listen(Events.MessageBulkDelete, (messages, source) =>
    record(
      source.guild,
      "messages",
      (lng) =>
        i18n.t("messagesDeleted", { lng, total: messages.size }) + " · " + channel(source.id),
      source.id,
    ),
  );
}
