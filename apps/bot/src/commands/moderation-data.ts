import {
  InteractionContextType,
  PermissionFlagsBits as P,
  type SlashCommandBuilder,
} from "discord.js";
import { i18n, type Language } from "../i18n/index.ts";
import { localize, localizedCommand } from "../i18n/discord.ts";
import type { ActionName } from "../database/moderation.ts";
export const labels = {
  reason: (lng: Language) => ({
    name: i18n.t("reasonOption", { lng }),
    description: i18n.t("reasonDescription", { lng }),
  }),
  member: (lng: Language) => ({
    name: i18n.t("userOption", { lng }),
    description: i18n.t("memberDescription", { lng }),
  }),
  banned: (lng: Language) => ({
    name: i18n.t("bannedOption", { lng }),
    description: i18n.t("bannedDescription", { lng }),
  }),
  minutes: (lng: Language) => ({
    name: i18n.t("minutesOption", { lng }),
    description: i18n.t("minutesDescription", { lng }),
  }),
  seconds: (lng: Language) => ({
    name: i18n.t("secondsOption", { lng }),
    description: i18n.t("secondsDescription", { lng }),
  }),
  amount: (lng: Language) => ({
    name: i18n.t("amountOption", { lng }),
    description: i18n.t("amountDescription", { lng }),
  }),
  newName: (lng: Language) => ({
    name: i18n.t("newNameOption", { lng }),
    description: i18n.t("newNameDescription", { lng }),
  }),
  caseId: (lng: Language) => ({
    name: i18n.t("caseIdOption", { lng }),
    description: i18n.t("caseIdDescription", { lng }),
  }),
  page: (lng: Language) => ({
    name: i18n.t("pageOption", { lng }),
    description: i18n.t("pageDescription", { lng }),
  }),
  logChannel: (lng: Language) => ({
    name: i18n.t("logChannelOption", { lng }),
    description: i18n.t("logChannelDescription", { lng }),
  }),
  disableLogs: (lng: Language) => ({
    name: i18n.t("disableLogsOption", { lng }),
    description: i18n.t("disableLogsDescription", { lng }),
  }),
};

function definition(
  permission: bigint,
  labels: (lng: Language) => { name: string; description: string },
  bot = permission,
) {
  const data = localizedCommand(labels)
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(permission);
  return { data, access: { guildOnly: true, memberPermissions: permission, botPermissions: bot } };
}
export const definitions = {
  ban: definition(P.BanMembers, (lng) => ({
    name: i18n.t("banCommand", { lng }),
    description: i18n.t("banDescription", { lng }),
  })),
  unban: definition(P.BanMembers, (lng) => ({
    name: i18n.t("unbanCommand", { lng }),
    description: i18n.t("unbanDescription", { lng }),
  })),
  kick: definition(P.KickMembers, (lng) => ({
    name: i18n.t("kickCommand", { lng }),
    description: i18n.t("kickDescription", { lng }),
  })),
  timeout: definition(P.ModerateMembers, (lng) => ({
    name: i18n.t("timeoutCommand", { lng }),
    description: i18n.t("timeoutDescription", { lng }),
  })),
  untimeout: definition(P.ModerateMembers, (lng) => ({
    name: i18n.t("untimeoutCommand", { lng }),
    description: i18n.t("untimeoutDescription", { lng }),
  })),
  nickname: definition(P.ManageNicknames, (lng) => ({
    name: i18n.t("nicknameCommand", { lng }),
    description: i18n.t("nicknameDescription", { lng }),
  })),
  warn: definition(
    P.ModerateMembers,
    (lng) => ({
      name: i18n.t("warnCommand", { lng }),
      description: i18n.t("warnDescription", { lng }),
    }),
    0n,
  ),
  warnings: definition(
    P.ModerateMembers,
    (lng) => ({
      name: i18n.t("warningsCommand", { lng }),
      description: i18n.t("warningsDescription", { lng }),
    }),
    0n,
  ),
  clearwarnings: definition(
    P.ModerateMembers,
    (lng) => ({
      name: i18n.t("clearwarningsCommand", { lng }),
      description: i18n.t("clearwarningsDescription", { lng }),
    }),
    0n,
  ),
  clear: definition(
    P.ManageMessages,
    (lng) => ({
      name: i18n.t("clearCommand", { lng }),
      description: i18n.t("clearDescription", { lng }),
    }),
    P.ManageMessages | P.ReadMessageHistory,
  ),
  lock: definition(P.ManageRoles, (lng) => ({
    name: i18n.t("lockCommand", { lng }),
    description: i18n.t("lockDescription", { lng }),
  })),
  unlock: definition(P.ManageRoles, (lng) => ({
    name: i18n.t("unlockCommand", { lng }),
    description: i18n.t("unlockDescription", { lng }),
  })),
  slowmode: definition(P.ManageChannels, (lng) => ({
    name: i18n.t("slowmodeCommand", { lng }),
    description: i18n.t("slowmodeDescription", { lng }),
  })),
  history: definition(
    P.ViewAuditLog,
    (lng) => ({
      name: i18n.t("historyCommand", { lng }),
      description: i18n.t("historyDescription", { lng }),
    }),
    0n,
  ),
} satisfies Record<
  ActionName | "warnings" | "history",
  { data: SlashCommandBuilder; access: object }
>;
export type Command = keyof typeof definitions;
export const names = Object.keys(definitions) as Command[];
export function forChannel(name: Command): name is "lock" | "unlock" | "clear" | "slowmode" {
  return name === "lock" || name === "unlock" || name === "clear" || name === "slowmode";
}
for (const name of names) {
  const { data } = definitions[name];
  if (name === "unban")
    data.addStringOption((o) =>
      localize(o, labels.banned).setMinLength(17).setMaxLength(20).setRequired(true),
    );
  else if (!forChannel(name))
    data.addUserOption((o) => localize(o, labels.member).setRequired(name !== "history"));
  if (name === "history" || name === "warnings") {
    data.addIntegerOption((o) => localize(o, labels.page).setMinValue(1).setMaxValue(1000000));
    continue;
  }
  if (name === "clear")
    data.addIntegerOption((o) =>
      localize(o, labels.amount).setMinValue(1).setMaxValue(100).setRequired(true),
    );
  if (name === "timeout")
    data.addIntegerOption((o) =>
      localize(o, labels.minutes).setMinValue(1).setMaxValue(40320).setRequired(true),
    );
  if (name === "slowmode")
    data.addIntegerOption((o) =>
      localize(o, labels.seconds).setMinValue(0).setMaxValue(21600).setRequired(true),
    );
  data.addStringOption((o) =>
    localize(o, labels.reason).setMinLength(1).setMaxLength(256).setRequired(true),
  );
  if (name === "nickname")
    data.addStringOption((o) => localize(o, labels.newName).setMinLength(1).setMaxLength(32));
  if (name === "clearwarnings")
    data.addStringOption((o) => localize(o, labels.caseId).setMinLength(17).setMaxLength(20));
}
