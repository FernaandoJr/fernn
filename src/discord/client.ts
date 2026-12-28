import { Client, Events, GatewayIntentBits } from "discord.js";
import { dispatcher } from "../interactions/dispatcher.ts";
import { failure, type Log } from "../log.ts";
import { eventManager } from "./events.ts";

export function createClient(log: Log, developerIds: readonly string[] = []) {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
    allowedMentions: { parse: [] },
  });
  const events = eventManager(client, log);
  events.listen(Events.InteractionCreate, dispatcher(log, undefined, undefined, developerIds));
  events.listen(Events.Error, (error) => log("client.error", failure(error)));
  events.listen(Events.ShardError, (error, shard) =>
    log("gateway.error", { shard, ...failure(error) }),
  );
  events.listen(Events.ShardReconnecting, (shard) => log("gateway.reconnecting", { shard }));
  events.listen(Events.ShardResume, (shard) => log("gateway.resumed", { shard }));
  events.listen(
    Events.ClientReady,
    (ready) => log("client.ready", { application: ready.user.id, guilds: ready.guilds.cache.size }),
    true,
  );
  return client;
}
