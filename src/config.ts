const getRequiredEnv = (name: string): string => {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
};

const token = getRequiredEnv("DISCORD_TOKEN");
const clientId = getRequiredEnv("DISCORD_CLIENT_ID");
const mongoUri = getRequiredEnv("MONGODB_URI");
const environment = getRequiredEnv("ENVIRONMENT").trim().toUpperCase();

const GLOBAL_ENVS = new Set(["P", "GLOBAL", "PRODUCTION"]);
const GUILD_ENVS = new Set(["G", "GUILD", "DEVELOPMENT"]);

if (!GLOBAL_ENVS.has(environment) && !GUILD_ENVS.has(environment)) {
  throw new Error(
    `Invalid ENVIRONMENT "${process.env.ENVIRONMENT}". Valid values: P | GLOBAL | PRODUCTION (global deploy) or G | GUILD | DEVELOPMENT (guild-scoped deploy).`,
  );
}

const deployGlobally = GLOBAL_ENVS.has(environment);
const guildId = deployGlobally ? process.env.DISCORD_GUILD_ID : getRequiredEnv("DISCORD_GUILD_ID");

const r2AccountId = getRequiredEnv("R2_ACCOUNT_ID");
const r2AccessKeyId = getRequiredEnv("R2_ACCESS_KEY_ID");
const r2SecretAccessKey = getRequiredEnv("R2_SECRET_ACCESS_KEY");
const r2BucketName = getRequiredEnv("R2_BUCKET_NAME");
const r2Endpoint = process.env.R2_ENDPOINT ?? `https://${r2AccountId}.r2.cloudflarestorage.com`;
const r2PublicBaseUrl = getRequiredEnv("R2_PUBLIC_URL").replace(/\/$/, "");

export const config = {
  token,
  clientId,
  mongoUri,
  guildId,
  deployGlobally,
  r2: {
    accountId: r2AccountId,
    accessKeyId: r2AccessKeyId,
    secretAccessKey: r2SecretAccessKey,
    bucketName: r2BucketName,
    endpoint: r2Endpoint,
    publicUrl: r2PublicBaseUrl,
  },
} as const;
