import { openProgress } from "./xp.ts";
import { showRank, customize } from "./rank.ts";
import { auditData, auditPermission, auditCommand } from "./audit.ts";
import { roomData, openRoom } from "./voice.ts";
import { rolesData, openRoles } from "./roles.ts";
import { openSettings } from "./settings.ts";
import { definitions, names, labels } from "./moderation-data.ts";
import { logSettings } from "./records.ts";
import {
  ChannelType,
  chatInputApplicationCommandMention,
  ApplicationCommandType,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
  type SlashCommandBuilder,
} from "discord.js";
import type { Log } from "../log.ts";
import type { Services } from "../database/session.ts";
import { i18n, interactionLanguage, type Language } from "../i18n/index.ts";
import { localize, localizedCommand } from "../i18n/discord.ts";
import { card, type Card, type Icons } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";
import { server, bot, uptime, role, channel } from "./details.ts";
import { account, avatars, banner } from "./profiles.ts";
import { languagePanel } from "./languages.ts";
import { ping } from "./ping.ts";
import type { CommandDefinition } from "./registry.ts";

const channelLabels = (lng: Language) => ({
  name: i18n.t("channelOption", { lng }),
  description: i18n.t("channelDescription", { lng }),
});
const roleLabels = (lng: Language) => ({
  name: i18n.t("roleOption", { lng }),
  description: i18n.t("roleDescription", { lng }),
});
const userLabels = (lng: Language) => ({
  name: i18n.t("userOption", { lng }),
  description: i18n.t("userDescription", { lng }),
});
const customizeData = localizedCommand((lng) => ({
  name: i18n.t("customizeCommand", { lng }),
  description: i18n.t("customizeDescription", { lng }),
})).setContexts(InteractionContextType.Guild);
const boardData = localizedCommand((lng) => ({
  name: i18n.t("xpBoardCommand", { lng }),
  description: i18n.t("xpBoardDescription", { lng }),
})).setContexts(InteractionContextType.Guild);
const historyData = localizedCommand((lng) => ({
  name: i18n.t("xpHistoryCommand", { lng }),
  description: i18n.t("xpHistoryDescription", { lng }),
})).setContexts(InteractionContextType.Guild);
const rankData = localizedCommand((lng) => ({
  name: i18n.t("rankCommand", { lng }),
  description: i18n.t("rankDescription", { lng }),
}))
  .setContexts(InteractionContextType.Guild)
  .addUserOption((option) => localize(option, userLabels));
const settingsData = localizedCommand((lng) => ({
  name: i18n.t("settingsCommand", { lng }),
  description: i18n.t("settingsDescription", { lng }),
}))
  .setContexts(InteractionContextType.Guild)
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addChannelOption((o) => localize(o, labels.logChannel).addChannelTypes(ChannelType.GuildText))
  .addBooleanOption((o) => localize(o, labels.disableLogs));
const helpData = localizedCommand((lng) => ({
  name: i18n.t("helpCommand", { lng }),
  description: i18n.t("helpDescription", { lng }),
})).setContexts(InteractionContextType.Guild);
const channelinfoData = localizedCommand((lng) => ({
  name: i18n.t("channelinfoCommand", { lng }),
  description: i18n.t("channelinfoDescription", { lng }),
}))
  .setContexts(InteractionContextType.Guild)
  .addChannelOption((option) => localize(option, channelLabels));
const roleinfoData = localizedCommand((lng) => ({
  name: i18n.t("roleinfoCommand", { lng }),
  description: i18n.t("roleinfoDescription", { lng }),
}))
  .setContexts(InteractionContextType.Guild)
  .addRoleOption((option) => localize(option, roleLabels).setRequired(true));
const uptimeData = localizedCommand((lng) => ({
  name: i18n.t("uptimeCommand", { lng }),
  description: i18n.t("uptimeDescription", { lng }),
})).setContexts(InteractionContextType.Guild);
const botinfoData = localizedCommand((lng) => ({
  name: i18n.t("botinfoCommand", { lng }),
  description: i18n.t("botinfoDescription", { lng }),
})).setContexts(InteractionContextType.Guild);
const serverinfoData = localizedCommand((lng) => ({
  name: i18n.t("serverinfoCommand", { lng }),
  description: i18n.t("serverinfoDescription", { lng }),
})).setContexts(InteractionContextType.Guild);
const userinfoData = localizedCommand((lng) => ({
  name: i18n.t("userinfoCommand", { lng }),
  description: i18n.t("userinfoDescription", { lng }),
}))
  .setContexts(InteractionContextType.Guild)
  .addUserOption((option) => localize(option, userLabels));
const bannerData = localizedCommand((lng) => ({
  name: i18n.t("bannerCommand", { lng }),
  description: i18n.t("bannerDescription", { lng }),
}))
  .setContexts(InteractionContextType.Guild)
  .addUserOption((option) => localize(option, userLabels));
const avatarData = localizedCommand((lng) => ({
  name: i18n.t("avatarCommand", { lng }),
  description: i18n.t("avatarDescription", { lng }),
}))
  .setContexts(InteractionContextType.Guild)
  .addUserOption((option) => localize(option, userLabels));
const languageData = localizedCommand((lng) => ({
  name: i18n.t("languageCommand", { lng }),
  description: i18n.t("languageDescription", { lng }),
})).setContexts(InteractionContextType.Guild);

type Input = ChatInputCommandInteraction;
type Data = Pick<SlashCommandBuilder, "toJSON">;

function help(input: Input, log: Log): Panel {
  const lng = interactionLanguage(input);
  function group(label: string, commands: Data[]) {
    const lines = commands.map((builder) => {
      const data = builder.toJSON();
      // O nome precisa corresponder ao seletor do Discord, mesmo com preferência pessoal.
      const name = data.name_localizations?.[input.locale] ?? data.name;
      const description = data.description_localizations?.[lng] ?? data.description;
      const registered = input.client.application?.commands.cache.find(
        (command) =>
          command.type === ApplicationCommandType.ChatInput && command.name === data.name,
      );
      const link = registered
        ? chatInputApplicationCommandMention(data.name, registered.id)
        : `**/${name}**`;
      return `${link}  ${description}`;
    });
    return { tone: "info" as const, title: label, label, body: lines.join("\n\n") };
  }
  const moderation: Data[] = names
    .map((name) => definitions[name])
    .filter((def) => input.memberPermissions?.has(def.access.memberPermissions))
    .map((def) => def.data);
  if (input.memberPermissions?.has(auditPermission)) moderation.push(auditData);
  log("help.visibility", {
    moderation: moderation.length,
    owner: input.guild?.ownerId === input.user.id,
  });
  const modLabel = i18n.t("moderation", { lng });
  const guild = [serverinfoData, channelinfoData, roleinfoData, rolesData, roomData];
  if (input.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) guild.push(settingsData);
  return {
    picker: i18n.t("helpCategory", { lng }),
    shortcut: 3,
    pages: [
      group(i18n.t("profileCategory", { lng }), [
        languageData,
        avatarData,
        bannerData,
        userinfoData,
        rankData,
        boardData,
        historyData,
        customizeData,
      ]),
      group(i18n.t("serverCategory", { lng }), guild),
      group(i18n.t("botCategory", { lng }), [helpData, ping, botinfoData, uptimeData]),
      moderation.length
        ? group(modLabel, moderation)
        : {
            label: modLabel,
            title: modLabel,
            tone: "info",
            body: i18n.t("moderationUnavailable", { lng }),
          },
    ],
  };
}

export function utilities(
  open: (input: Input, spec: Panel) => Promise<void>,
  icons: Icons,
  services: Services,
  log: Log,
): CommandDefinition[] {
  async function reply(input: Input, content: Card) {
    await input.reply({
      ...card(interactionLanguage(input), content, icons),
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
  }
  function command(data: Data, execute: (input: Input) => Promise<void>): CommandDefinition {
    return { data, access: { guildOnly: true }, cooldownMs: 2000, execute };
  }
  return [
    command(rankData, (input) => showRank(input, services, log)),
    command(boardData, (input) => openProgress(input, services, open, log, false)),
    command(historyData, (input) => openProgress(input, services, open, log, true)),
    command(customizeData, (input) => customize(input, services, open, log)),
    command(languageData, (input) => open(input, languagePanel(input, "users", services))),
    command(avatarData, (input) => {
      const spec = avatars(input);
      return spec.pages.length > 1 ? open(input, spec) : reply(input, spec.pages[0]!);
    }),
    command(bannerData, async (input) => {
      await input.deferReply({ flags: MessageFlags.Ephemeral });
      await input.editReply(card(interactionLanguage(input), await banner(input), icons));
    }),
    command(userinfoData, (input) => reply(input, account(input, icons))),
    command(serverinfoData, (input) => reply(input, server(input))),
    command(botinfoData, (input) => reply(input, bot(input))),
    command(uptimeData, (input) => reply(input, uptime(input))),
    command(roleinfoData, (input) => reply(input, role(input))),
    command(channelinfoData, (input) => reply(input, channel(input))),
    auditCommand(services),
    command(roomData, (input) => openRoom(input, open, services)),
    command(rolesData, (input) => openRoles(input, open, services, icons)),
    command(helpData, (input) => open(input, help(input, log))),
    {
      data: settingsData,
      access: { guildOnly: true, memberPermissions: PermissionFlagsBits.ManageGuild },
      cooldownMs: 2000,
      execute: (input: Input) => {
        const channel = input.options.getChannel("logs");
        const off = input.options.getBoolean("disable-logs");
        if (channel && off)
          return reply(input, {
            tone: "warning",
            body: i18n.t("invalidAction", { lng: interactionLanguage(input) }),
          });
        if (channel || off) return open(input, logSettings(input, services, channel?.id ?? null));
        return openSettings(input, open, services, icons);
      },
    },
  ];
}
