import { i18n } from "./i18n/index.ts";
import { SetupError } from "./log.ts";
export interface Config {
  token: string;
  appId: string;
  guildId?: string;
  preview?: boolean;
  developerIds?: readonly string[];
}

export function readConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const token = env.DISCORD_TOKEN?.trim();
  if (!token || /\s/.test(token))
    throw new SetupError(i18n.t("invalidSetting", { setting: "DISCORD_TOKEN" }));
  const appId = env.DISCORD_CLIENT_ID?.trim();
  const guildId = env.DISCORD_GUILD_ID?.trim();
  const snowflake = /^[1-9]\d{16,19}$/;
  if (!appId || !snowflake.test(appId))
    throw new SetupError(i18n.t("invalidSetting", { setting: "DISCORD_CLIENT_ID" }));
  if (guildId && !snowflake.test(guildId))
    throw new SetupError(i18n.t("invalidSetting", { setting: "DISCORD_GUILD_ID" }));
  const preview = env.FERNN_PREVIEW === "true";
  if (preview && !guildId)
    throw new SetupError(i18n.t("invalidSetting", { setting: "DISCORD_GUILD_ID" }));
  const raw = env.DISCORD_DEVELOPER_IDS?.trim();
  const developerIds = raw ? raw.split(",").map((id) => id.trim()) : undefined;
  if (developerIds?.some((id) => !snowflake.test(id)))
    throw new SetupError(i18n.t("invalidSetting", { setting: "DISCORD_DEVELOPER_IDS" }));
  return {
    token,
    appId,
    ...(preview ? { preview } : {}),
    ...(developerIds ? { developerIds } : {}),
    ...(guildId ? { guildId } : {}),
  };
}
