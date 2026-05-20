import { createRest, guildCommandsRoute, requireGuildId } from "./rest.ts";

const guildId = requireGuildId();
const rest = createRest();

console.log(`Clearing all guild commands for guild ${guildId}...`);

await rest.put(guildCommandsRoute(guildId), { body: [] });

console.log("Guild commands cleared.");
