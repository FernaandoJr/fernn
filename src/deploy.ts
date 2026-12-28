import { REST, Routes } from "discord.js";
import { required } from "./config.ts";
import { ping } from "./ping.ts";

const clientId = required("DISCORD_CLIENT_ID");
const guildId = required("DISCORD_GUILD_ID");
const rest = new REST().setToken(required("DISCORD_TOKEN"));

await rest.post(Routes.applicationGuildCommands(clientId, guildId), { body: ping.toJSON() });
console.log(`/ping registrado no servidor ${guildId}.`);
