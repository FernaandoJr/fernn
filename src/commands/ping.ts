import { InteractionContextType, MessageFlags, type ChatInputCommandInteraction } from "discord.js";
import { i18n, interactionLanguage } from "../i18n/index.ts";
import { localizedCommand } from "../i18n/discord.ts";

export const ping = localizedCommand((lng) => ({
  name: i18n.t("pingCommand", { lng }),
  description: i18n.t("showLatency", { lng }),
})).setContexts(InteractionContextType.Guild);

export async function runPing(
  interaction: Pick<ChatInputCommandInteraction, "reply" | "locale">,
  gateway: number,
) {
  const lng = interactionLanguage(interaction);
  const content =
    !Number.isFinite(gateway) || gateway < 0
      ? i18n.t("waitingForLatency", { lng })
      : i18n.t("latencyInMilliseconds", { lng, ms: Math.round(gateway) });
  await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}
