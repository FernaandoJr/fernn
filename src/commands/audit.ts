import { InteractionContextType, MessageFlags, PermissionFlagsBits as P } from "discord.js";
import type { Services } from "../database/session.ts";
import { auditPageSize } from "../database/audit.ts";
import { auditLabels, type AuditAction } from "../discord/audit.ts";
import { localize, localizedCommand } from "../i18n/discord.ts";
import { interactionLanguage, i18n } from "../i18n/index.ts";
import { labels } from "./moderation-data.ts";
import type { CommandDefinition } from "./registry.ts";
import { date } from "./details.ts";

export const auditPermission = P.ViewAuditLog | P.ManageGuild;
export const auditData = localizedCommand((lng) => ({
  name: i18n.t("auditCommand", { lng }),
  description: i18n.t("auditDescription", { lng }),
}))
  .setContexts(InteractionContextType.Guild)
  .setDefaultMemberPermissions(auditPermission)
  .addUserOption((o) =>
    localize(o, (lng) => ({
      name: i18n.t("userOption", { lng }),
      description: i18n.t("auditUserHint", { lng }),
    })),
  )
  .addStringOption((o) =>
    localize(o, (lng) => ({
      name: i18n.t("auditActionOption", { lng }),
      description: i18n.t("auditActionHint", { lng }),
    })).setAutocomplete(true),
  )
  .addIntegerOption((o) =>
    localize(o, (lng) => ({
      name: i18n.t("auditDaysOption", { lng }),
      description: i18n.t("auditDaysHint", { lng }),
    }))
      .setMinValue(1)
      .setMaxValue(365),
  )
  .addIntegerOption((o) => localize(o, labels.page).setMinValue(1).setMaxValue(1000000));
const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function auditCommand(services: Services): CommandDefinition {
  return {
    data: auditData,
    access: { guildOnly: true, memberPermissions: auditPermission },
    cooldownMs: 1500,
    autocomplete: {
      action: (input) => {
        const text = normalize(input.options.getFocused());
        return Object.entries(auditLabels(interactionLanguage(input)))
          .filter(([value, name]) => normalize(name + " " + value).includes(text))
          .map(([value, name]) => ({ value, name }));
      },
    },
    async execute(input) {
      const lng = interactionLanguage(input);
      const action = input.options.getString("action");
      const page = input.options.getInteger("page") ?? 1;
      const days = input.options.getInteger("days") ?? 365;
      const user = input.options.getUser("user")?.id ?? null;
      const titles = auditLabels(lng);
      await input.deferReply({ flags: MessageFlags.Ephemeral });
      if (!services.audit) return input.editReply(i18n.t("dbRequired", { lng }));
      if (action !== null && !Object.hasOwn(titles, action))
        return input.editReply(i18n.t("auditActionHint", { lng }));
      const rows = await services.audit.search(input.guildId!, { user, action, days, page });
      const body = rows.slice(0, auditPageSize).map((row) => {
        const title = titles[row.action as AuditAction] ?? i18n.t("eventLogs", { lng });
        const detail = row.body.length > 335 ? row.body.slice(0, 332) + "…" : row.body;
        return "**" + title + "**  ·  " + date(row.createdAt.getTime()) + "\n" + detail;
      });
      const content = [
        i18n.t("auditPage", { lng, page }),
        ...body,
        !rows.length && i18n.t("auditEmpty", { lng }),
        rows.length > auditPageSize && i18n.t("auditNext", { lng, page: page + 1 }),
      ]
        .filter(Boolean)
        .join("\n\n");
      return input.editReply({
        content,
        allowedMentions: { parse: [] },
        flags: MessageFlags.SuppressEmbeds,
      });
    },
  };
}
