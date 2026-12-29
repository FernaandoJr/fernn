import { privateChannel, record } from "../discord/audit.ts";
import {
  MessageFlags,
  PermissionFlagsBits as P,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { i18n, interactionLanguage, serverLanguage, type Language } from "../i18n/index.ts";
import type { Case, RecordAction, ModerationStore } from "../database/moderation.ts";
import type { Services } from "../database/session.ts";
import type { Card } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";
import { definitions, forChannel } from "./moderation-data.ts";
import { safe, line, date } from "./details.ts";

export function summary(
  lng: Language,
  entry: RecordAction,
  preview = false,
  privateNotice = false,
) {
  const { action, id, targetId, moderatorId, detail, seconds, reason } = entry;
  const data = definitions[action].data.toJSON();
  const command = data.name_localizations?.[lng] ?? data.name;
  const target = forChannel(action) ? `<#${targetId}>` : `<@${targetId}>`;
  const lines = [`**/${command}**  ${target}  ·  ${i18n.t("caseNumber", { lng, id })}`];
  if (!privateNotice) lines.push(line(i18n.t("moderator", { lng }), `<@${moderatorId}>`));
  if (seconds !== null)
    lines.push(line(i18n.t("durationSeconds", { lng }), seconds.toLocaleString(lng)));
  if (action === "nickname") lines.push(detail ? safe(detail) : i18n.t("resetNickname", { lng }));
  if (action === "clearwarnings")
    lines.push(
      preview
        ? detail
          ? i18n.t("caseNumber", { lng, id: detail })
          : i18n.t("allWarnings", { lng })
        : i18n.t("warningsRemoved", { lng, total: Number(detail) }),
    );
  if (action === "clear")
    lines.push(
      preview
        ? i18n.t("checkMessages", { lng, total: Number(detail) })
        : i18n.t("deletedCount", { lng, total: Number(detail) }),
    );
  if (entry.expiresAt) {
    const options = { lng, when: date(entry.expiresAt.getTime()) };
    lines.push(
      entry.expiresAt.getTime() <= Date.now()
        ? i18n.t("strikeExpired", options)
        : i18n.t("strikeExpires", options),
    );
  }
  lines.push(line(i18n.t("reasonLabel", { lng }), safe(reason)));
  return lines.join("\n");
}

export function describe(lng: Language, row: Case) {
  const status =
    row.status === "failed"
      ? i18n.t("caseFailed", { lng })
      : row.status === "unknown"
        ? i18n.t("caseUnknown", { lng })
        : row.status === "pending"
          ? i18n.t("casePending", { lng })
          : row.reversedBy
            ? i18n.t("caseReversed", { lng, id: row.reversedBy })
            : i18n.t("actionDone", { lng });
  return (
    summary(lng, row, row.status !== "done") +
    "\n-# " +
    date(row.createdAt.getTime()) +
    " · " +
    status
  );
}

function destination(input: Pick<ButtonInteraction, "guild">, id: string) {
  if (input.guild) return privateChannel(input.guild, id);
}

export function logSettings(
  input: ChatInputCommandInteraction,
  services: Services,
  id: string | null,
): Panel {
  const lng = interactionLanguage(input);
  const title = i18n.t("logSettings", { lng });
  const channel = `<#${id}>`;
  return {
    pages: [
      {
        tone: "warning",
        title,
        label: title,
        body: id
          ? i18n.t("logWarning", { lng, channel })
          : i18n.t("disableLogsDescription", { lng }),
      },
    ],
    saveError: i18n.t("dbRequired", { lng }),
    async save(_, button): Promise<Card> {
      if (!button.memberPermissions?.has(P.ManageGuild))
        return { tone: "error", body: i18n.t("missingMemberPermissions", { lng }) };
      if (
        id &&
        button.guild?.channels.cache
          .get(id)
          ?.permissionsFor(button.guild.roles.everyone)
          ?.has(P.ViewChannel)
      )
        return { tone: "warning", body: i18n.t("privateLogOnly", { lng }) };
      if (
        id &&
        !destination(button, id)
          ?.permissionsFor(button.user.id)
          ?.has(P.ViewChannel | P.SendMessages)
      )
        return { tone: "warning", body: i18n.t("logDenied", { lng }) };
      if (!(await services.moderation?.setLogChannel(input.guildId!, id)))
        return { tone: "error", body: i18n.t("dbRequired", { lng }) };
      services.automation?.invalidate(input.guildId!);
      return {
        tone: "success",
        body: id ? i18n.t("logsEnabled", { lng, channel }) : i18n.t("logsDisabled", { lng }),
      };
    },
  };
}

export async function notify(
  input: Pick<ButtonInteraction, "guild" | "guildId" | "client" | "user"> & {
    locale: ButtonInteraction["locale"] | Language;
  },
  row: Case,
  store: ModerationStore,
  services: Services,
) {
  const { guildId, targetId, action } = row;
  const lng = interactionLanguage(input);
  const language = serverLanguage(guildId);
  const warnings: string[] = [];
  const options = { allowedMentions: { parse: [] }, flags: MessageFlags.SuppressEmbeds as const };
  try {
    const id = await store.logChannel(guildId);
    if (id) {
      const target = destination(input, id);
      if (target && input.guild)
        await record(
          services,
          input.guild,
          "moderation",
          {
            id: "case:" + row.id,
            action: row.action,
            actor: row.moderatorId,
            target: row.targetId,
            time: row.createdAt.getTime(),
            body: summary(language, row),
          },
          target,
        );
      else warnings.push(i18n.t("logFailed", { lng }));
    }
  } catch {
    warnings.push(i18n.t("logFailed", { lng }));
  }
  if (!forChannel(action) && (action !== "clearwarnings" || row.detail !== "0")) {
    const preferred = interactionLanguage({ user: { id: targetId }, locale: "", guildId });
    const title = i18n.t("actionNotice", { lng: preferred, guild: safe(input.guild!.name) });
    try {
      await input.client.users.send(targetId, {
        ...options,
        content: title + "\n" + summary(preferred, row, false, true),
      });
    } catch {
      warnings.push(i18n.t("dmFailed", { lng }));
    }
  }
  if (warnings.length) await services.reportNotice?.(guildId, "deliveryFailure", row.id);
  return warnings;
}
