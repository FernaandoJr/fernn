import { REST, Routes } from "discord.js";

import { commandData } from "../commands/index.ts";
import { config } from "../config.ts";

export function createRest(): REST {
  return new REST().setToken(config.token);
}

export function requireGuildId(): string {
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  if (!guildId) {
    throw new Error("DISCORD_GUILD_ID is required for guild-scoped command operations.");
  }
  return guildId;
}

export function guildCommandsRoute(guildId: string) {
  return Routes.applicationGuildCommands(config.clientId, guildId);
}

export function globalCommandsRoute() {
  return Routes.applicationCommands(config.clientId);
}

export { commandData, config };
