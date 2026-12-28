import { Client, Events, GatewayIntentBits } from "discord.js";
import { ping, pingReply } from "./ping.ts";

export function createClient() {
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });

  client.once(Events.ClientReady, (ready) => {
    console.log(`Fernn conectado como ${ready.user.tag}.`);
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== ping.name) return;
    try {
      await interaction.reply(pingReply(client.ws.ping));
    } catch (error) {
      console.error("Falha ao responder ao /ping.", error);
    }
  });

  return client;
}
