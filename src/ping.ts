import { InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";

export const ping = new SlashCommandBuilder()
  .setName("ping")
  .setDescription("Mostra a latência da conexão do Fernn com o Discord.")
  .setContexts(InteractionContextType.Guild);

export function pingReply(latency: number) {
  return {
    content: latency < 0 ? "Pong! Aguardando a primeira medição." : `Pong! Gateway em ${latency} ms.`,
    flags: MessageFlags.Ephemeral as const,
  };
}
