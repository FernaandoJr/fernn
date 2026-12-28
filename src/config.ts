import { SetupError } from "./log.ts";
export interface Config {
  token: string;
  appId: string;
  guildId?: string;
}

export function readConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const token = env.DISCORD_TOKEN?.trim();
  if (!token || /\s/.test(token)) throw new SetupError("DISCORD_TOKEN ausente ou inválido.");
  const appId = env.DISCORD_CLIENT_ID?.trim();
  const guildId = env.DISCORD_GUILD_ID?.trim();
  const snowflake = /^[1-9]\d{16,19}$/;
  if (!appId || !snowflake.test(appId))
    throw new SetupError("DISCORD_CLIENT_ID ausente ou inválido.");
  if (guildId && !snowflake.test(guildId)) throw new SetupError("DISCORD_GUILD_ID inválido.");
  return { token, appId, ...(guildId ? { guildId } : {}) };
}
