import { progress } from "./progression.ts";
import { Events, PermissionFlagsBits as P, type Message, type PartialMessage } from "discord.js";
import type { Services } from "../database/session.ts";
import { i18n, serverLanguage } from "../i18n/index.ts";
import { privateChannel, record } from "./audit.ts";
import { filterNames, inspectText, traffic } from "./filters.ts";
import type { eventManager } from "./events.ts";
import { failure, type Log } from "../log.ts";

export function protect(events: ReturnType<typeof eventManager>, services: Services, log: Log) {
  const count = traffic();
  const notified = new Map<string, number>();
  async function check(message: Message | PartialMessage, edit: boolean) {
    const { guild, author, member, channelId, id } = message;
    if (
      !guild ||
      !author ||
      !member ||
      message.partial ||
      author.bot ||
      message.webhookId ||
      message.system ||
      author.id === guild.ownerId ||
      message.pinned
    )
      return;
    const timestamp = message.editedTimestamp ?? message.createdTimestamp;
    if (!timestamp || Date.now() - timestamp > 60000) return;
    const snapshot = await services.automation?.read(guild.id);
    const config = snapshot?.automation.protection;
    if (!snapshot || !config || config.mode === "off" || !config.filters.length) return;
    const channel = message.channel;
    if (
      !channel ||
      channel.isDMBased() ||
      channelId === snapshot.logChannelId ||
      config.channels.includes(channelId) ||
      (channel.parentId && config.channels.includes(channel.parentId)) ||
      (channel.isThread() &&
        channel.parent?.parentId &&
        config.channels.includes(channel.parent.parentId)) ||
      config.users.includes(author.id) ||
      config.roles.some((role) => member.roles.cache.has(role))
    )
      return;
    const permissions = channel.permissionsFor(member);
    if (!permissions || permissions.has(P.ManageGuild) || permissions.has(P.ManageMessages)) return;
    const key = guild.id + ":" + author.id;
    const text = services.messageContent ? message.content : "";
    const hits = count(key, snapshot.revision, config, id, text, edit, timestamp);
    if (!hits) return;
    if (config.filters.includes("mentions")) {
      const mentioned = new Set([
        ...message.mentions.users.keys(),
        ...message.mentions.roles.keys(),
      ]);
      if (mentioned.size > config.limits.mentions) hits.push("mentions");
    }
    if (text) hits.push(...inspectText(config, text));
    if (!hits.length) return;
    const latest = channel.messages.cache.get(id);
    if (latest && latest.editedTimestamp !== message.editedTimestamp) return;
    const lng = serverLanguage(guild.id);
    let removed = false;
    let outcome = i18n.t("guardSimulated", { lng });
    if (config.mode === "delete") {
      outcome = i18n.t("guardFailed", { lng });
      if (message.deletable) {
        try {
          await message.delete();
          removed = true;
          outcome = i18n.t("guardRemoved", { lng });
        } catch (error) {
          log("automod.delete_failed", failure(error));
        }
      }
    }
    if (!snapshot.logChannelId) return;
    if (
      config.mode === "delete" &&
      (await services.automation?.read(guild.id))?.logChannelId !== snapshot.logChannelId
    )
      return;
    const dest = privateChannel(guild, snapshot.logChannelId);
    if (!dest) return;
    const labels = filterNames(lng);
    const now = Date.now();
    const quiet = (notified.get(key) ?? 0) > now;
    if (!quiet) {
      if (notified.size >= 10000) notified.delete(notified.keys().next().value!);
      notified.set(key, now + 10000);
    }
    const result = await progress(services, snapshot, member, id, hits, removed, log).catch(
      (error: unknown) => {
        log("automod.progression_failed", { id, ...failure(error) });
        return i18n.t("caseUnknown", { lng });
      },
    );
    await record(
      services,
      guild,
      "moderation",
      {
        action: "automod",
        id: "automod:" + id + ":" + timestamp,
        source: channelId,
        target: author.id,
        body: [
          "<@" + author.id + "> · <#" + channelId + "> · " + id,
          hits.map((k) => labels[k]).join(" · "),
          outcome,
          result,
        ]
          .filter(Boolean)
          .join("\n"),
        quiet,
      },
      dest,
    );
  }
  events.listen(Events.MessageCreate, (message) => check(message, false));
  events.listen(Events.MessageUpdate, (before, after) => {
    if (after.editedTimestamp && after.editedTimestamp !== before.editedTimestamp)
      return check(after, true);
  });
}
