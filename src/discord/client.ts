import { voiceEvents } from "./voice.ts";
import { automationEvents } from "./automation.ts";
import { createRegistry } from "../commands/registry.ts";
import type { Services } from "../database/session.ts";
import { Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { dispatcher } from "../interactions/dispatcher.ts";
import { failure, type Log } from "../log.ts";
import { eventManager } from "./events.ts";

export function createClient(
  log: Log,
  developerIds: readonly string[] = [],
  previewGuild?: string,
  services: Services = {},
) {
  const client = new Client({
    intents: [
      ...(services.messageContent ? [GatewayIntentBits.MessageContent] : []),
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildModeration,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMessageReactions,
      GatewayIntentBits.GuildExpressions,
      GatewayIntentBits.GuildVoiceStates,
    ],
    partials: [Partials.Message, Partials.Reaction, Partials.GuildMember, Partials.User],
    allowedMentions: { parse: [] },
  });
  const events = eventManager(client, log);
  automationEvents(events, services, log);
  voiceEvents(events, services, log);
  const icons = new Map<string, string>();
  const { registered, routes } = createRegistry(log, icons, services, previewGuild);
  events.listen(Events.InteractionCreate, dispatcher(log, registered, routes, developerIds));

  events.listen(
    Events.ClientReady,
    async (ready) => {
      const emojis = await ready.application.emojis.fetch();
      for (const emoji of emojis.values())
        if (emoji.name && emoji.available) icons.set(emoji.name, emoji.id);
      log("emojis.loaded", { count: icons.size });
    },
    true,
  );
  events.listen(
    Events.ClientReady,
    async (ready) => {
      const commands = await ready.application.commands.fetch();
      log("commands.loaded", { count: commands.size });
    },
    true,
  );
  events.listen(Events.Error, (error) => log("client.error", failure(error)));
  events.listen(Events.ShardError, (error, shard) =>
    log("gateway.error", { shard, ...failure(error) }),
  );
  events.listen(Events.ShardReconnecting, (shard) => log("gateway.reconnecting", { shard }));
  events.listen(Events.ShardResume, (shard) => log("gateway.resumed", { shard }));
  events.listen(
    Events.ClientReady,
    (ready) =>
      log("client.ready", {
        application: ready.user.id,
        guilds: ready.guilds.cache.size,
        messageContent: ready.options.intents.has(GatewayIntentBits.MessageContent),
      }),
    true,
  );
  return client;
}
