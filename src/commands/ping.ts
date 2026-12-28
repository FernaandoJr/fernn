import {
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";

export const ping = new SlashCommandBuilder()
  .setName("ping")
  .setDescription("Mostra a latência e o tempo de atividade do Fernn.")
  .setContexts(InteractionContextType.Guild);

export function pingText(gateway: number, elapsed: number, uptime: number) {
  const seconds = Math.floor(uptime / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const latency = gateway < 0 ? "aguardando medição" : `${Math.round(gateway)} ms`;
  return [
    "🏓 **Pong!**",
    `Gateway · ${latency}`,
    `Confirmação da interação · ${Math.round(elapsed)} ms`,
    `Online há ${hours}h ${minutes}min ${seconds % 60}s`,
  ].join("\n");
}

export async function runPing(
  interaction: Pick<ChatInputCommandInteraction, "deferReply" | "editReply">,
  gateway: number,
  uptime: number,
) {
  const start = performance.now();
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.editReply({ content: pingText(gateway, performance.now() - start, uptime) });
}
