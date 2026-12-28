import { createClient } from "./client.ts";
import { required } from "./config.ts";

const token = required("DISCORD_TOKEN");
const client = createClient();

process.once("SIGINT", () => void client.destroy());
process.once("SIGTERM", () => void client.destroy());

await client.login(token);
