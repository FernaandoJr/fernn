import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Events, Locale, MessageFlags, type Client } from "discord.js";
import { afterEach, expect, it, vi } from "vitest";
import { connect, connectionOptions, fileOptions } from "../../src/database/client.ts";
import { attachDatabase, synchronizeClient } from "../../src/database/session.ts";
import {
  rememberLanguage,
  loadPreferences,
  interactionLanguage,
  serverLanguage,
} from "../../src/i18n/index.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import { request } from "../request.ts";
import { lifecycle } from "../../src/discord/lifecycle.ts";

const url = "postgresql://fernn_dev_app:fake@db.example/fernn_dev";
const local = "postgresql://fernn_test:fake@127.0.0.1:5432/fernn_test";
const prefs = {
  users: new Map([["user", Locale.SpanishES as const]]),
  guilds: new Map([["guild", Locale.PortugueseBR as const]]),
};
afterEach(() => {
  loadPreferences({ users: new Map(), guilds: new Map() });
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it.each([
  "invalid",
  url + "?sslmode=disable",
  url + "#fragment",
  url.replace("postgresql", "http"),
  url.replace("app", "migrate"),
  url.replaceAll("dev", "prod"),
  url.replace(":fake", ""),
])("rejeita parâmetros inseguros ou outro ambiente %#", (value) => {
  expect(() => connectionOptions(value, "app", "pem")).toThrow(/DATABASE_URL/);
});

it("isola contas de aplicação, testes e migração e recusa migração de produção", () => {
  expect(connectionOptions(url, "app", "cert")).toMatchObject({
    max: 5,
    ssl: { cert: "cert", ca: "cert", key: "cert", rejectUnauthorized: true },
  });
  expect(() => connectionOptions(url, "app")).toThrow();
  expect(() => connectionOptions(url, "app", "pem", 0)).toThrow();
  expect(() => connectionOptions(url, "migrate", "pem")).toThrow();
  expect(() => connectionOptions(url, "test")).toThrow();
  expect(() => connectionOptions(local.replace("fernn_test:", "postgres:"), "test")).toThrow();
  expect(() => connectionOptions(local.replace("127.0.0.1", "example.org"), "test")).toThrow();
  expect(connectionOptions(local, "test")).toMatchObject({ ssl: false, port: 5432 });
  const migration = url.replace("app", "migrate");
  expect(connectionOptions(migration, "migrate", "pem")).toMatchObject({ max: 1 });
  vi.stubEnv("NODE_ENV", "production");
  expect(() => connectionOptions(migration.replaceAll("dev", "prod"), "migrate", "pem")).toThrow();
  expect(connectionOptions(url.replaceAll("dev", "prod"), "app", "pem")).toHaveProperty(
    "database",
    "fernn_prod",
  );
});

function clientFixture() {
  const cache = new Map<string, object>();
  const events = Object.assign(new EventEmitter(), { guilds: { cache } });
  return { events, cache, client: events as unknown as Client };
}

it("lê o perfil externo, controla o pool e fecha mesmo antes do login", async () => {
  const root = mkdtempSync(join(tmpdir(), "fernn-test-"));
  const file = join(root, "app.env"),
    cert = join(root, "test.pem");
  const { client } = clientFixture();
  const log = vi.fn();
  try {
    writeFileSync(cert, "fake");
    writeFileSync(file, "DATABASE_URL=" + url);
    expect(() => fileOptions(file, "app")).toThrow(/DATABASE_SSL_CERT/);
    writeFileSync(
      file,
      "DATABASE_URL=" + url + "\nDATABASE_SSL_CERT=" + cert + "\nDATABASE_POOL_MAX=3",
    );
    const options = fileOptions(file, "app");
    expect(options.max).toBe(3);
    const { db, close } = connect(options, log);
    db.$client.emit("error", new Error("private"));
    expect(log).toHaveBeenCalledWith("database.pool_error", { error: "Error" });
    await close();
    expect(attachDatabase(client, undefined, log)).toBeUndefined();
    const detach = attachDatabase(client, file, log);
    expect(detach).toBeDefined();
    await detach?.();
  } finally {
    unlinkSync(file);
    unlinkSync(cert);
    rmdirSync(root);
  }
});

it("usa preferência pessoal, Discord, servidor e inglês nessa ordem", () => {
  loadPreferences(prefs);
  expect(interactionLanguage({ user: { id: "user" }, guildId: "guild", locale: "en-US" })).toBe(
    "es-ES",
  );
  expect(interactionLanguage({ guildId: "guild", locale: "es-419" })).toBe("es-ES");
  expect(interactionLanguage({ guildId: "guild", locale: "fr" })).toBe("pt-BR");
  expect(interactionLanguage({ guildId: "other", locale: "fr" })).toBe("en-US");
  expect(serverLanguage("guild")).toBe("pt-BR");
});

it("mantém o ping durante uma falha, tenta reconectar e recarrega idiomas", async () => {
  vi.useFakeTimers();
  const { events, cache, client } = clientFixture();
  const synchronize = vi
    .fn()
    .mockRejectedValueOnce(new Error("private"))
    .mockResolvedValue(undefined);
  const preferences = vi.fn().mockResolvedValue(prefs);
  const log = vi.fn();
  const close = synchronizeClient(client, { synchronize, preferences }, log);
  cache.set("guild", {});
  events.emit(Events.GuildCreate);
  expect(synchronize).not.toHaveBeenCalled();
  events.emit(Events.ClientReady);
  await vi.advanceTimersByTimeAsync(0);
  expect(log).toHaveBeenCalledWith("database.unavailable", { error: "Error", retryMs: 1000 });
  const ping = request({ client: { ws: { ping: 42 } } });
  await dispatcher(log)(ping.input);
  expect(ping.reply).toHaveBeenCalledWith({ content: "42 ms", flags: MessageFlags.Ephemeral });
  await vi.advanceTimersByTimeAsync(1000);
  expect(synchronize).toHaveBeenCalledTimes(2);
  const translated = request();
  await dispatcher(log)(translated.input);
  expect(translated.reply).toHaveBeenCalledWith(
    expect.objectContaining({ content: "Esperando la primera medición." }),
  );
  await vi.advanceTimersByTimeAsync(60000);
  expect(preferences).toHaveBeenCalledTimes(2);
  expect(synchronize).toHaveBeenCalledTimes(2);
  cache.delete("guild");
  events.emit(Events.GuildDelete);
  await vi.advanceTimersByTimeAsync(0);
  expect(synchronize).toHaveBeenLastCalledWith([]);
  await close();
  expect(vi.getTimerCount()).toBe(0);
});

it("processa mudanças durante a sincronização sem sobrepor transações", async () => {
  const { events, cache, client } = clientFixture();
  const gate = Promise.withResolvers<void>();
  const synchronize = vi.fn().mockReturnValueOnce(gate.promise).mockResolvedValue(undefined);
  const close = synchronizeClient(
    client,
    { synchronize, preferences: vi.fn().mockResolvedValue(prefs) },
    vi.fn(),
  );
  events.emit(Events.ClientReady);
  cache.set("new", {});
  events.emit(Events.GuildCreate);
  expect(synchronize).toHaveBeenCalledOnce();
  gate.resolve();
  await vi.waitFor(() => expect(synchronize).toHaveBeenCalledTimes(2));
  expect(synchronize).toHaveBeenLastCalledWith(["new"]);
  await close();
});

it("fecha o banco uma vez mesmo se falhar ao desconectar o Discord", async () => {
  const close = vi.fn().mockResolvedValue(undefined);
  const bot = lifecycle(
    { login: vi.fn(), destroy: vi.fn().mockRejectedValue(new Error("offline")) },
    vi.fn(),
    close,
  );
  await expect(bot.stop()).rejects.toThrow("offline");
  await expect(bot.stop()).rejects.toThrow("offline");
  expect(close).toHaveBeenCalledOnce();
});

const startupTimeout = 10000;
it.each(["migrate", "language"])(
  "a CLI de %s rejeita argumentos ausentes sem acessar o banco",
  (name) => {
    const result = spawnSync(process.execPath, ["src/cli/" + name + ".ts"], {
      encoding: "utf8",
      env: { ...process.env, DATABASE_APP_FILE: "" },
      timeout: startupTimeout,
    });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("database.");
    expect(result.stdout).not.toContain("postgresql://");
  },
  startupTimeout + 2000,
);

it("ignora uma leitura iniciada antes de salvar a nova preferência", async () => {
  const { client, events } = clientFixture();
  const pending = Promise.withResolvers<typeof prefs>();
  const preferences = vi.fn().mockReturnValue(pending.promise);
  const close = synchronizeClient(client, { synchronize: vi.fn(), preferences }, vi.fn());
  events.emit(Events.ClientReady);
  await vi.waitFor(() => expect(preferences).toHaveBeenCalledOnce());
  rememberLanguage("users", "user", Locale.EnglishUS);
  pending.resolve(prefs);
  await pending.promise;
  expect(interactionLanguage({ locale: "pt-BR", user: { id: "user" } })).toBe(Locale.EnglishUS);
  await close();
});
