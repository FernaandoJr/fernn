type Setting = "DISCORD_TOKEN" | "DISCORD_CLIENT_ID" | "DISCORD_GUILD_ID";

export function required(name: Setting): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Defina ${name} no ambiente ou no .env.`);
  return value;
}
