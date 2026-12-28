import {
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";

export const ping = new SlashCommandBuilder()
  .setName("ping")
  .setDescription("Mostra a latência do Fernn.")
  .setContexts(InteractionContextType.Guild);

export function pingText(gateway: number) {
  return !Number.isFinite(gateway) || gateway < 0
    ? "Aguardando medição."
    : Math.round(gateway) + " ms";
}

export async function runPing(
  interaction: Pick<ChatInputCommandInteraction, "reply">,
  gateway: number,
) {
  await interaction.reply({ content: pingText(gateway), flags: MessageFlags.Ephemeral });
}
