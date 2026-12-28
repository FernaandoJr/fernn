import { Client, Events, GatewayIntentBits, type ChatInputCommandInteraction } from "discord.js";
import { commands } from "../commands/registry.ts";
import { failure, type Log } from "../log.ts";

type Request = Pick<
  ChatInputCommandInteraction,
  "id" | "commandName" | "replied" | "deferred" | "deferReply" | "editReply"
>;

export function dispatcher(log: Log) {
  const active = new Set<string>();
  return async function dispatch(interaction: Request, gateway: number, uptime: number) {
    const handler = commands.handlers.get(interaction.commandName);
    if (!handler || interaction.deferred || interaction.replied || active.has(interaction.id))
      return;
    active.add(interaction.id);
    try {
      await handler(interaction, gateway, uptime);
      log("command.ok", { command: interaction.commandName });
    } catch (error) {
      log("command.failed", { command: interaction.commandName, ...failure(error) });
    } finally {
      active.delete(interaction.id);
    }
  };
}

export function createClient(log: Log) {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
    allowedMentions: { parse: [] },
  });
  const dispatch = dispatcher(log);
  client.on(Events.InteractionCreate, (interaction) => {
    if (interaction.isChatInputCommand())
      void dispatch(interaction, client.ws.ping, client.uptime ?? 0);
  });
  client.on(Events.Error, (error) => log("client.error", failure(error)));
  client.on(Events.ShardError, (error, shard) =>
    log("gateway.error", { shard, ...failure(error) }),
  );
  client.on(Events.ShardReconnecting, (shard) => log("gateway.reconnecting", { shard }));
  client.on(Events.ShardResume, (shard) => log("gateway.resumed", { shard }));
  client.once(Events.ClientReady, (ready) =>
    log("client.ready", { application: ready.user.id, guilds: ready.guilds.cache.size }),
  );
  return client;
}
