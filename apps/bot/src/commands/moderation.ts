import { exclusive } from "../discord/emergency.ts";
import {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits as P,
  DiscordAPIError,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { i18n, interactionLanguage } from "../i18n/index.ts";
import { accessDenied, moderationTarget } from "../interactions/permissions.ts";
import { failure, type Log } from "../log.ts";
import type { Card, Icons } from "../ui/components.ts";
import { card } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";
import type { CommandDefinition } from "./registry.ts";
import { definitions, names, forChannel } from "./moderation-data.ts";
import { describe, notify, summary } from "./records.ts";
import type { Services } from "../database/session.ts";
import {
  pageSize,
  type RecordAction,
  type ActionName,
  type ModerationStore,
} from "../database/moderation.ts";

type Input = ChatInputCommandInteraction;
type Operation = () => Promise<unknown>;
const snowflake = /^[1-9]\d{16,19}$/;

function request(input: Input, action: ActionName): RecordAction | null {
  const options = input.options;
  const targetId = forChannel(action)
    ? input.channelId
    : action === "unban"
      ? options.getString("user-id", true).trim()
      : options.getUser("user", true).id;
  const reason = options.getString("reason", true).trim();
  if (!reason || reason.length > 256 || !snowflake.test(targetId)) return null;
  let detail = null,
    seconds = null;
  if (action === "timeout") {
    const minutes = options.getInteger("minutes", true);
    if (minutes < 1 || minutes > 40320) return null;
    seconds = minutes * 60;
  } else if (action === "slowmode") {
    seconds = options.getInteger("seconds", true);
    if (seconds < 0 || seconds > 21600) return null;
  } else if (action === "clear") {
    const amount = options.getInteger("amount", true);
    if (amount < 1 || amount > 100) return null;
    detail = String(amount);
  } else if (action === "nickname") {
    detail = options.getString("name")?.trim() ?? null;
    if (detail === "") return null;
  } else if (action === "clearwarnings") {
    detail = options.getString("case")?.trim() ?? null;
    if (detail !== null && !snowflake.test(detail)) return null;
  }
  return {
    id: input.id,
    guildId: input.guildId!,
    moderatorId: input.user.id,
    targetId,
    reason,
    action,
    seconds,
    detail,
  };
}

async function prepare(
  input: ButtonInteraction,
  entry: RecordAction,
  store: ModerationStore,
): Promise<string | Operation> {
  const { action, targetId, guildId, reason, moderatorId, id, seconds } = entry;
  const lng = interactionLanguage(input);
  const denied = accessDenied(input, definitions[action].access, undefined, new Set());
  if (denied) return denied;
  const guild = input.guild;
  if (!guild || guild.id !== guildId || input.user.id !== moderatorId)
    return i18n.t("interactionDenied", { lng });
  const audit = `[${id} · ${moderatorId}] ${reason}`;
  if (forChannel(action)) {
    const channel = input.channel;
    if (
      !channel ||
      channel.id !== targetId ||
      (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)
    )
      return i18n.t("onlyText", { lng });
    if (action === "slowmode") return () => channel.setRateLimitPerUser(seconds!, audit);
    if (action === "clear") {
      const messages = await channel.messages.fetch({
        limit: Number(entry.detail),
        before: id,
        cache: false,
      });
      const ids = messages.filter((m) => !m.pinned && m.bulkDeletable).map((m) => m.id);
      return async () => {
        // A API de exclusão em lote aceita no mínimo duas mensagens.
        if (ids.length === 1) await channel.messages.delete(ids[0]!);
        const count = ids.length > 1 ? (await channel.bulkDelete(ids, true)).size : ids.length;
        entry.detail = String(count);
      };
    }
    const previous = await store.locked(guildId, targetId);
    const overwrite = channel.permissionOverwrites.cache.get(guildId);
    const blocked = overwrite?.deny.has(P.SendMessages);
    if (action === "lock") {
      if (previous || blocked) return i18n.t("lockMismatch", { lng });
      entry.detail = overwrite?.allow.has(P.SendMessages) ? "allow" : "inherit";
      return () =>
        channel.permissionOverwrites.edit(guildId, { SendMessages: false }, { reason: audit });
    }
    if (!previous || !blocked) return i18n.t("lockMismatch", { lng });
    return () =>
      channel.permissionOverwrites.edit(
        guildId,
        { SendMessages: previous.detail === "allow" ? true : null },
        { reason: audit },
      );
  }
  if (action === "unban") return () => guild.bans.remove(targetId, audit);
  const member = await moderationTarget(
    input,
    action === "untimeout" ? "timeout" : action,
    targetId,
  );
  if (typeof member === "string") return member;
  switch (action) {
    case "ban":
      return () => member.ban({ reason: audit });
    case "kick":
      return () => member.kick(audit);
    case "timeout":
      return () => member.timeout(seconds! * 1000, audit);
    case "untimeout":
      return () => member.timeout(null, audit);
    case "nickname":
      return () => member.setNickname(entry.detail, audit);
    case "warn":
    case "clearwarnings":
      return async () => {};
  }
}

export function moderationCommands(
  open: (input: Input, spec: Panel, ttl?: number) => Promise<void>,
  icons: Icons,
  services: Services,
  log: Log,
): CommandDefinition[] {
  const active = new Set<string>();
  async function apply(input: ButtonInteraction, entry: RecordAction, cutoff: Date): Promise<Card> {
    const lng = interactionLanguage(input);
    const key = entry.guildId + ":" + entry.targetId;
    const store = services.moderation;
    if (!store) return { tone: "error", body: i18n.t("dbRequired", { lng }) };
    if (active.has(key)) return { tone: "warning", body: i18n.t("actionBusy", { lng }) };
    active.add(key);
    const label = i18n.t("caseNumber", { lng, id: entry.id });
    let started = false;
    try {
      if (
        (entry.action === "lock" || entry.action === "unlock") &&
        (await services.raids?.get(entry.guildId))?.locks.some(
          (lock) => lock.channel === entry.targetId,
        )
      )
        return { tone: "warning", body: i18n.t("raidBusy", { lng }) };
      const execute = await prepare(input, entry, store);
      if (typeof execute === "string") return { tone: "warning", body: execute };
      if (!(await store.begin(entry)))
        return { tone: "warning", body: i18n.t("interactionUnavailable", { lng }) };
      started = true;
      let status: "done" | "unknown" | "failed" = "done";
      try {
        await execute();
      } catch (error) {
        log("moderation.discord_failed", { id: entry.id, ...failure(error) });
        status =
          error instanceof DiscordAPIError && error.status >= 400 && error.status < 500
            ? "failed"
            : "unknown";
      }
      const row = await store.finish(entry, status, cutoff);
      if (status !== "done") return { tone: "error", body: describe(lng, row) };
      const warnings = await notify(input, row, store, services);
      return {
        tone: warnings.length ? "warning" : "success",
        title: i18n.t("actionDone", { lng }),
        body: [summary(lng, row), ...warnings].join("\n"),
      };
    } catch (error) {
      log("moderation.unconfirmed", { id: entry.id, ...failure(error) });
      return started
        ? { tone: "error", title: label, body: i18n.t("caseUnknown", { lng }) }
        : { tone: "error", body: i18n.t("actionNotStarted", { lng }) };
    } finally {
      active.delete(key);
    }
  }
  return names.map((name) => {
    const { data, access } = definitions[name];
    return {
      data,
      access,
      cooldownMs: 3000,
      async execute(input: Input) {
        const lng = interactionLanguage(input);
        const store = services.moderation;
        const reject = async (body: string) =>
          input.reply({ content: body, flags: MessageFlags.Ephemeral });
        if (!store) return reject(i18n.t("dbRequired", { lng }));
        if (name === "warnings" || name === "history") {
          const page = input.options.getInteger("page") ?? 1;
          const target = input.options.getUser("user", name === "warnings");
          await input.deferReply({ flags: MessageFlags.Ephemeral });
          const rows = await store.history(
            input.guildId!,
            target?.id ?? null,
            page,
            name === "warnings",
          );
          const lines = rows.slice(0, pageSize).map((row) => describe(lng, row));
          if (rows.length > pageSize) lines.push(i18n.t("nextCases", { lng, page: page + 1 }));
          await input.editReply(
            card(
              lng,
              {
                tone: "info",
                title: i18n.t("moderation", { lng }),
                body: lines.join("\n\n") || i18n.t("noCases", { lng }),
              },
              icons,
            ),
          );
          return;
        }
        const entry = request(input, name);
        if (!entry) return reject(i18n.t("invalidAction", { lng }));
        const title = i18n.t("confirmAction", { lng });
        const cutoff = new Date();
        await open(
          input,
          {
            pages: [{ tone: "warning", title, label: title, body: summary(lng, entry, true) }],
            saveError: i18n.t("caseUnknown", { lng }),
            save: (_, button) =>
              button.guild && (entry.action === "lock" || entry.action === "unlock")
                ? exclusive(button.guild, () => apply(button, entry, cutoff))
                : apply(button, entry, cutoff),
          },
          60000,
        );
      },
    };
  });
}
