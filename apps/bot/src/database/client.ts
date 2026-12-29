import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { Pool, type PoolConfig } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { i18n } from "../i18n/index.ts";
import { failure, SetupError, type Log } from "../log.ts";

type Purpose = "app" | "migrate" | "test";
function invalid() {
  return new SetupError(i18n.t("invalidSetting", { setting: "DATABASE_URL" }));
}

// Não encaminhar parâmetros da URL para pg. Eles podem substituir as opções TLS.
export function connectionOptions(
  raw: string,
  purpose: Purpose,
  cert?: string,
  max = 5,
): PoolConfig {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw invalid();
  }
  const database = url.pathname.slice(1);
  const user = url.username;
  const local = purpose === "test";
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    !url.password ||
    url.search ||
    url.hash ||
    !Number.isInteger(max) ||
    max < 1 ||
    max > 10 ||
    url.port === "0"
  )
    throw invalid();
  if (local) {
    if (url.hostname !== "127.0.0.1" || database !== "fernn_test" || user !== "fernn_test")
      throw invalid();
  } else {
    if (
      !cert ||
      !["fernn_dev", "fernn_prod"].includes(database) ||
      user !== database + "_" + purpose ||
      (purpose === "migrate" && database !== "fernn_dev") ||
      (database === "fernn_prod" && process.env.NODE_ENV !== "production")
    )
      throw invalid();
  }
  return {
    host: url.hostname,
    port: Number(url.port || 5432),
    database,
    user,
    password: decodeURIComponent(url.password),
    ssl: local ? false : { ca: cert!, cert: cert!, key: cert!, rejectUnauthorized: true },
    max: purpose === "migrate" ? 1 : max,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    statement_timeout: 10000,
    query_timeout: 15000,
    application_name: "fernn-" + purpose,
  };
}

export function fileOptions(path: string, purpose: "app" | "migrate") {
  const values = parseEnv(readFileSync(path, "utf8"));
  if (!values.DATABASE_SSL_CERT)
    throw new SetupError(i18n.t("invalidSetting", { setting: "DATABASE_SSL_CERT" }));
  const cert = readFileSync(values.DATABASE_SSL_CERT, "utf8");
  return connectionOptions(
    values.DATABASE_URL ?? "",
    purpose,
    cert,
    Number(values.DATABASE_POOL_MAX ?? 5),
  );
}

export function connect(options: PoolConfig, log: Log) {
  const pool = new Pool(options);
  pool.on("error", (error) => log("database.pool_error", failure(error)));
  return { db: drizzle(pool), close: () => pool.end() };
}
