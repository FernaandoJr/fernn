import { i18n } from "../../src/i18n/index.ts";
import { describe, expect, it, vi } from "vitest";
import { GatewayIntentBits, Locale, MessageFlags, SlashCommandBuilder } from "discord.js";
import { commands, registry } from "../../src/commands/registry.ts";
import { ping, runPing } from "../../src/commands/ping.ts";
import { readConfig } from "../../src/config.ts";
import { failure, log, SetupError } from "../../src/log.ts";
import { createApi, object } from "../../src/discord/api.ts";
import { createClient } from "../../src/discord/client.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import { request } from "../request.ts";
import { lifecycle } from "../../src/discord/lifecycle.ts";

const appId = "123456789123456789";
const config = { token: "test", appId };
const env = { DISCORD_TOKEN: " test ", DISCORD_CLIENT_ID: appId };

describe("ambiente e logs", () => {
  it("lê e normaliza credenciais e servidor opcional", () => {
    expect(readConfig(env)).toEqual(config);
    expect(readConfig({ ...env, DISCORD_GUILD_ID: appId })).toEqual({ ...config, guildId: appId });
  });
  it.each([
    {},
    { ...env, DISCORD_TOKEN: " " },
    { ...env, DISCORD_TOKEN: "Bot x" },
    { ...env, DISCORD_CLIENT_ID: "-1" },
    { ...env, DISCORD_GUILD_ID: "texto" },
  ])("rejeita configurações inválidas %#", (entry) => {
    expect(() => readConfig(entry)).toThrow(/DISCORD_/);
  });
  it("não imprime mensagens, URLs e objetos de erro", () => {
    const output = vi.spyOn(console, "log").mockImplementation(() => {});
    log("failed", failure(Object.assign(new Error("private"), { code: 50013 })));
    log("failed", failure({ code: "discord.com/private" }));
    log("failed", failure(Object.assign(new Error("private"), { code: "ECONNRESET" })));
    expect(output).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(output.mock.calls)).not.toContain("private");
    expect(output).toHaveBeenCalledWith(expect.stringContaining("50013"));
    expect(failure(new SetupError("invalid"))).toEqual({ reason: "invalid" });
    expect(failure(null)).toEqual({ error: "UnknownError" });
  });
  it("cria um adaptador REST sem conectar", () => {
    expect(createApi("example")).toHaveProperty("get");
    expect(() => object(null)).toThrow();
    expect(() => object([])).toThrow();
  });
});

describe("registro e resposta", () => {
  it("serializa o ping global com contexto de servidor", () => {
    expect(JSON.parse(JSON.stringify(commands.payload.slice(0, 1))) as unknown)
      .toMatchInlineSnapshot(`
      [
        {
          "contexts": [
            0,
          ],
          "description": "Shows Fernn’s latency.",
          "description_localizations": {
            "es-419": "Muestra la latencia de Fernn.",
            "es-ES": "Muestra la latencia de Fernn.",
            "pt-BR": "Mostra a latência do Fernn.",
          },
          "name": "ping",
          "options": [],
          "type": 1,
        },
      ]
    `);
    expect([...commands.handlers.keys()]).toEqual([
      "ping",
      "rank",
      "ranking",
      "xp-history",
      "customize",
      "language",
      "avatar",
      "banner",
      "userinfo",
      "serverinfo",
      "botinfo",
      "uptime",
      "roleinfo",
      "channelinfo",
      "audit",
      "room",
      "roles",
      "help",
      "settings",
      "ban",
      "unban",
      "kick",
      "timeout",
      "untimeout",
      "nickname",
      "warn",
      "warnings",
      "clearwarnings",
      "clear",
      "lock",
      "unlock",
      "slowmode",
      "history",
    ]);
  });
  it("recusa nomes duplicados e comandos incompletos", () => {
    const definition = { data: ping, execute: vi.fn() };
    expect(() => registry([definition, definition])).toThrow(i18n.t("duplicateCommand"));
    expect(() => registry([{ ...definition, data: new SlashCommandBuilder() }])).toThrow();
  });
  it.each([
    [42.2, "42 ms"],
    [0, "0 ms"],
    [-1, "Aguardando a primeira medição."],
    [NaN, "Aguardando a primeira medição."],
  ] as const)("mostra apenas a latência para %s", async (value, content) => {
    const reply = vi.fn();
    await runPing({ reply, locale: Locale.PortugueseBR }, value);
    expect(reply).toHaveBeenCalledWith({ content, flags: MessageFlags.Ephemeral });
  });
  it("responde em privado", async () => {
    const reply = vi.fn();
    await runPing({ reply, locale: Locale.PortugueseBR }, 35);
    expect(reply).toHaveBeenCalledWith({ content: "35 ms", flags: MessageFlags.Ephemeral });
  });
  it("ignora respostas já iniciadas", async () => {
    const dispatch = dispatcher(vi.fn());
    for (const change of [{ replied: true }, { deferred: true }]) {
      const { input, reply } = request(change);
      await dispatch(input);
      expect(reply).not.toHaveBeenCalled();
    }
  });
  it("processa uma interação concorrente uma vez", async () => {
    const dispatch = dispatcher(vi.fn());
    const { input, reply } = request();
    await Promise.all([dispatch(input), dispatch(input)]);
    expect(reply).toHaveBeenCalledOnce();
  });
  it.each([403, 404, 429, 500, 10062, 40060])(
    "registra erro %s sem enviar uma segunda resposta",
    async (code) => {
      const logger = vi.fn();
      const dispatch = dispatcher(logger);
      const { input, reply } = request();
      reply.mockRejectedValue({ code });
      await dispatch(input);
      expect(logger).toHaveBeenCalledWith("command.failed", expect.objectContaining({ code }));
      expect(reply).toHaveBeenCalledOnce();
    },
  );
});

describe("ciclo de vida", () => {
  it("usa os eventos da automação sem acesso ao conteúdo e não conecta na construção", async () => {
    const client = createClient(vi.fn());
    expect(client.options.intents.bitfield).toBe(
      GatewayIntentBits.Guilds |
        GatewayIntentBits.GuildModeration |
        GatewayIntentBits.GuildMembers |
        GatewayIntentBits.GuildMessages |
        GatewayIntentBits.GuildMessageReactions |
        GatewayIntentBits.GuildExpressions |
        GatewayIntentBits.GuildVoiceStates,
    );
    expect(client.isReady()).toBe(false);
    await client.destroy();
  });
  it("confere a identidade antes do login e encerra uma vez", async () => {
    const verify = vi.fn().mockResolvedValue(undefined);
    const client = {
      login: vi.fn().mockResolvedValue("ok"),
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    const bot = lifecycle(client, vi.fn());
    await bot.start(config, verify);
    expect(verify).toHaveBeenCalledBefore(client.login);
    expect(client.login).toHaveBeenCalledWith("test");
    await Promise.all([bot.stop(), bot.stop()]);
    expect(client.destroy).toHaveBeenCalledOnce();
    await bot.start(config, verify);
    expect(client.login).toHaveBeenCalledOnce();
  });
  it("não conecta com identidade divergente", async () => {
    const client = { login: vi.fn(), destroy: vi.fn().mockResolvedValue(undefined) };
    await expect(
      lifecycle(client, vi.fn()).start(config, vi.fn().mockRejectedValue(new Error("id"))),
    ).rejects.toThrow("id");
    expect(client.login).not.toHaveBeenCalled();
  });
  it("desconecta após falha no login", async () => {
    const client = {
      login: vi.fn().mockRejectedValue(new Error("offline")),
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    await expect(lifecycle(client, vi.fn()).start(config, vi.fn())).rejects.toThrow("offline");
    expect(client.destroy).toHaveBeenCalledOnce();
  });
  it("propaga falha no fechamento", async () => {
    const bot = lifecycle(
      { login: vi.fn(), destroy: vi.fn().mockRejectedValue(new Error("offline")) },
      vi.fn(),
    );
    await expect(bot.stop()).rejects.toThrow("offline");
  });
});
