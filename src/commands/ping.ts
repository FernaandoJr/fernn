import { InteractionContextType, MessageFlags, type ChatInputCommandInteraction } from "discord.js";
import { translator } from "../i18n/index.ts";
import { localizedCommand } from "../i18n/discord.ts";

export const ping = localizedCommand("ping").setContexts(InteractionContextType.Guild);

export function pingText(gateway: number, locale: string) {
  const { t } = translator(locale);
  return !Number.isFinite(gateway) || gateway < 0
    ? t("ping.waiting")
    : t("ping.result", { ms: Math.round(gateway) });
}

export async function runPing(
  interaction: Pick<ChatInputCommandInteraction, "reply" | "locale">,
  gateway: number,
) {
  await interaction.reply({
    content: pingText(gateway, interaction.locale),
    flags: MessageFlags.Ephemeral,
  });
}
