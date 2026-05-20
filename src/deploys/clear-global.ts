import { createRest, globalCommandsRoute } from "./rest.ts";

const rest = createRest();

console.log("Clearing all global application commands...");

await rest.put(globalCommandsRoute(), { body: [] });

console.log("Global commands cleared.");
