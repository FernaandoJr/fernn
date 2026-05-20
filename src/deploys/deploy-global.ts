import { createRest, commandData, globalCommandsRoute } from "./rest.ts";

const rest = createRest();

console.log(`Deploying ${commandData.length} command(s) globally...`);

await rest.put(globalCommandsRoute(), { body: commandData });

console.log("Global command deployment complete.");
