import { createRest, commandData, guildCommandsRoute, requireGuildId } from "./rest.ts";

const guildId = requireGuildId();
const rest = createRest();

console.log(`Deploying ${commandData.length} command(s) to guild ${guildId}...`);

await rest.put(guildCommandsRoute(guildId), { body: commandData });

console.log("Guild command deployment complete.");
