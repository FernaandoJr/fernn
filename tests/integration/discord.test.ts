import { automationStore } from "../../src/database/automation.ts";
import { createServer } from "node:net";
import { once } from "node:events";
import { connect, connectionOptions } from "../../src/database/client.ts";
import { repository } from "../../src/database/repository.ts";
import { synchronizeClient } from "../../src/database/session.ts";
import { request } from "../request.ts";
import { i18n } from "../../src/i18n/index.ts";
import { InteractionType, ApplicationCommandType, Events, MessageFlags, Routes } from "discord.js";
import { expect, it, vi } from "vitest";
import { commands } from "../../src/commands/registry.ts";
import { manage } from "../../src/cli/manage.ts";
import { inventory, plan } from "../../src/cli/plan.ts";
import { createClient } from "../../src/discord/client.ts";
import { guildIds, type Api } from "../../src/discord/api.ts";

const appId = "123456789123456789";
const guildId = "234567891234567890";
const config = { appId, token: "fake", guildId };
const confirm = ["--apply", appId];
const globalPath = Routes.applicationCommands(appId);
const guildPath = Routes.applicationGuildCommands(appId, guildId);

function discord(withUtilities = true) {
  const utilities = commands.payload
    .slice(1)
    .map((command, i) => ({ ...command, application_id: appId, id: String(i + 10) }));
  let global: Record<string, unknown>[] = [
    ...(withUtilities ? utilities : []),
    { application_id: appId, id: "1", name: "antigo", type: 1 },
  ];
  let local: Record<string, unknown>[] = [
    { application_id: appId, guild_id: guildId, id: "2", name: "ping", type: 1 },
  ];
  const get = vi.fn<Api["get"]>(async (path) => {
    if (path === Routes.currentApplication()) return { id: appId };
    if (path === Routes.userGuilds()) return [{ id: guildId }];
    if (path === globalPath) return global;
    if (path === guildPath) return local;
    throw new Error("Rota inesperada");
  });
  const post = vi.fn<Api["post"]>(async (path, options) => {
    if (path !== globalPath) throw new Error("Rota inesperada");
    if (!options?.body) throw new Error("Comando ausente");
    const command = commands.payload.find(
      (entry) => entry.name === (options.body as { name: string }).name,
    );
    expect(command).toBeDefined();
    expect(options?.body).toEqual(command);
    global = global.filter((entry) => entry.name !== command!.name);
    global.push({ ...command, application_id: appId, id: String(global.length + 100) });
  });
  const remove = vi.fn<Api["delete"]>(async (path) => {
    if (path === Routes.applicationCommand(appId, "1"))
      global = global.filter((entry) => entry.id !== "1");
    else if (path === Routes.applicationGuildCommand(appId, guildId, "2")) local = [];
    else throw new Error("Rota inesperada");
  });
  const api = { get, post, delete: remove };
  const backup = vi.fn().mockResolvedValue(undefined);
  const log = vi.fn();
  const run = (...args: string[]) => manage(api, config, args, log, backup);
  return { api, backup, log, run, global, local };
}

it("entrega /ping ao listener real do cliente sem abrir uma conexão", async () => {
  const log = vi.fn();
  const client = createClient(log);
  const interaction = {
    id: "1",
    commandName: "ping",
    type: InteractionType.ApplicationCommand,
    commandType: ApplicationCommandType.ChatInput,
    client,
    user: { id: "1" },
    guildId,
    options: { getSubcommand: () => null, getSubcommandGroup: () => null },
    locale: "pt-BR",
    deferred: false,
    replied: false,
    reply: vi.fn(),
  };
  try {
    const emitter: import("node:events").EventEmitter = client;
    emitter.emit(Events.InteractionCreate, {
      type: InteractionType.ApplicationCommand,
      commandType: ApplicationCommandType.PrimaryEntryPoint,
    });
    emitter.emit(Events.InteractionCreate, interaction);
    await vi.waitFor(() => expect(log).toHaveBeenCalledWith("command.ok", { command: "ping" }));
    expect(interaction.reply).toHaveBeenCalledWith({
      content: "Aguardando a primeira medição.",
      flags: MessageFlags.Ephemeral,
    });
    expect(interaction.reply).toHaveBeenCalledOnce();
    emitter.emit(Events.ClientReady, {
      application: {
        commands: { fetch: async () => new Map() },
        emojis: { fetch: async () => new Map() },
      },
      user: { id: appId },
      guilds: { cache: new Map() },
    });
    emitter.emit(Events.Error, new Error("error"));
    emitter.emit(Events.ShardError, new Error("error"), 0);
    emitter.emit(Events.ShardReconnecting, 0);
    emitter.emit(Events.ShardResume, 0);
    expect(log).toHaveBeenCalledWith("gateway.resumed", { shard: 0 });
  } finally {
    await client.destroy();
  }
});

it("lista e simula alterações sem escrever", async () => {
  const { run, log, api, backup } = discord();
  for (const command of ["list", "diff", "sync", "deploy", "clear"]) await run(command);
  expect(log).toHaveBeenCalledWith(
    "commands.registered",
    expect.objectContaining({ name: "antigo", scope: "global" }),
  );
  expect(log).toHaveBeenCalledWith(
    "commands.registered",
    expect.objectContaining({ name: "ping", scope: guildId }),
  );
  expect(api.delete).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();
  expect(backup).not.toHaveBeenCalled();
});

it("limpa antes de publicar, verifica o resultado e é idempotente", async () => {
  const { api, run, backup } = discord(false);
  await run("sync", ...confirm);
  expect(backup).toHaveBeenCalledBefore(api.delete);
  expect(api.delete).toHaveBeenCalledTimes(2);
  expect(api.delete).toHaveBeenCalledBefore(api.post);
  await run("sync", ...confirm);
  expect(api.post).toHaveBeenCalledTimes(commands.payload.length);
  expect(backup).toHaveBeenCalledOnce();
  expect(plan(await inventory(api, config), "diff")).toEqual([]);
});

it("limpa e publica em operações independentes", async () => {
  const { api, run } = discord(false);
  await run("clear", ...confirm);
  expect(api.delete).toHaveBeenCalledTimes(2);
  expect(api.post).not.toHaveBeenCalled();
  await run("deploy", ...confirm);
  expect(api.post).toHaveBeenCalledTimes(commands.payload.length);
  expect(api.delete).toHaveBeenCalledTimes(2);
});

it("deploy preserva comandos não relacionados e atualiza a descrição", async () => {
  const { api, global, run } = discord();
  global.push({ name: "ping", description: "antigo", type: 1, id: "3", application_id: appId });
  await run("deploy", ...confirm);
  expect(api.post).toHaveBeenCalledOnce();
  expect(api.delete).not.toHaveBeenCalled();
});

it("preserva o ponto de entrada de atividades", async () => {
  const { api, global, run } = discord(false);
  global.push({ name: "launch", type: 4, id: "4", application_id: appId });
  const before = await inventory(api, config);
  expect(plan(before, "clear")).toHaveLength(2);
  await run("diff");
  expect(api.delete).not.toHaveBeenCalled();
});

it.each([
  ["bad"],
  ["sync", "--apply"],
  ["clear", "--apply", "0"],
  ["list", ...confirm],
  ["diff", ...confirm],
])("rejeita argumentos inválidos %#", async (...args) => {
  const { api, run } = discord();
  await expect(run(...args)).rejects.toThrow();
  expect(api.get).not.toHaveBeenCalled();
});

it("bloqueia credenciais de outra aplicação", async () => {
  const { api, run } = discord();
  api.get.mockResolvedValueOnce({ id: "other" });
  await expect(run("clear", ...confirm)).rejects.toThrow(i18n.t("applicationMismatch"));
  expect(api.delete).not.toHaveBeenCalled();
});

it("bloqueia se o servidor esperado está ausente", async () => {
  const { api, run } = discord();
  api.get.mockResolvedValueOnce({ id: appId }).mockResolvedValueOnce([]);
  await expect(run("sync", ...confirm)).rejects.toThrow(i18n.t("testServerUnavailable"));
  expect(api.delete).not.toHaveBeenCalled();
});

it("aborta antes de escrever se falta acesso a um servidor", async () => {
  const { api, run } = discord();
  api.get
    .mockResolvedValueOnce({ id: appId })
    .mockResolvedValueOnce([{ id: guildId }])
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error("403"));
  await expect(run("clear", ...confirm)).rejects.toThrow("403");
  expect(api.delete).not.toHaveBeenCalled();
});

it("bloqueia resposta de outro escopo ou coleção inválida", async () => {
  const { api, run, local } = discord();
  local.push({ id: "3", name: "other", type: 1, application_id: appId });
  await expect(run("clear", ...confirm)).rejects.toThrow(i18n.t("unexpectedCommand"));
  api.get
    .mockResolvedValueOnce({ id: appId })
    .mockResolvedValueOnce([{ id: guildId }])
    .mockResolvedValueOnce(null);
  await expect(run("clear", ...confirm)).rejects.toThrow(i18n.t("invalidCommandList"));
  expect(api.delete).not.toHaveBeenCalled();
});

it("não prossegue quando o backup falha", async () => {
  const { api, backup, run } = discord();
  backup.mockRejectedValueOnce(new Error("disk"));
  await expect(run("sync", ...confirm)).rejects.toThrow("disk");
  expect(api.delete).not.toHaveBeenCalled();
});

it("detecta divergência na verificação final", async () => {
  const { api, run } = discord();
  api.delete.mockResolvedValue(undefined);
  await expect(run("clear", ...confirm)).rejects.toThrow(i18n.t("commandVerificationFailed"));
});

it("pagina pelos servidores e bloqueia ciclos e respostas inválidas", async () => {
  const { api } = discord();
  const page = Array.from({ length: 200 }, (_, i) => ({ id: String(i + 1) }));
  api.get.mockResolvedValueOnce(page).mockResolvedValueOnce([{ id: "201" }]);
  expect(await guildIds(api)).toHaveLength(201);
  expect(api.get.mock.calls[1]?.[1]?.query?.get("after")).toBe("200");
  api.get.mockResolvedValueOnce(page).mockResolvedValueOnce(page);
  await expect(guildIds(api)).rejects.toThrow(i18n.t("invalidServerPage"));
  api.get.mockResolvedValueOnce(null);
  await expect(guildIds(api)).rejects.toThrow(i18n.t("invalidServerList"));
});

it("trata opções omitidas como vazias e remove permissões antigas de ping", async () => {
  const { api, global, run } = discord();
  const current = { ...commands.payload[0], application_id: appId, id: "3", options: undefined };
  global.push(current);
  await run("deploy", ...confirm);
  expect(api.post).not.toHaveBeenCalled();
  Object.assign(current, { default_member_permissions: "8" });
  await run("deploy", ...confirm);
  expect(api.post).toHaveBeenCalledOnce();
});

it("detecta mudanças apenas nas traduções e ignora a ordem dos idiomas", async () => {
  const { api, global, run } = discord();
  const definition = commands.payload[0]!;
  if (!("description" in definition)) throw new Error("Esperava comando de barra");
  const translated = { ...definition.description_localizations };
  const remote = {
    ...definition,
    application_id: appId,
    id: "3",
    name_localizations: null,
    description_localizations: Object.fromEntries(Object.entries(translated).reverse()),
  };
  global.push(remote);
  await run("deploy", ...confirm);
  expect(api.post).not.toHaveBeenCalled();
  for (const path of [globalPath, guildPath]) {
    const call = api.get.mock.calls.find(([route]) => route === path);
    expect(call?.[1]?.query?.get("with_localizations")).toBe("true");
  }
  remote.description_localizations["pt-BR"] = "Texto anterior";
  await run("deploy", ...confirm);
  expect(api.post).toHaveBeenCalledOnce();
  await run("deploy", ...confirm);
  expect(api.post).toHaveBeenCalledOnce();
});

it("o listener do Discord continua respondendo quando o PostgreSQL fecha a conexão", async () => {
  const server = createServer((socket) => socket.destroy());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Sem porta local");
  const log = vi.fn();
  const client = createClient(log);
  const emitter: import("node:events").EventEmitter = client;
  const { db, close } = connect(
    connectionOptions(
      "postgresql://fernn_test:fake@127.0.0.1:" + address.port + "/fernn_test",
      "test",
    ),
    log,
  );
  const detach = synchronizeClient(client, repository(db), log);
  try {
    emitter.emit(Events.ClientReady, {
      application: {
        commands: { fetch: async () => new Map() },
        emojis: { fetch: async () => new Map() },
      },
      user: { id: appId },
      guilds: { cache: new Map() },
    });
    await vi.waitFor(
      () =>
        expect(log).toHaveBeenCalledWith(
          "database.unavailable",
          expect.objectContaining({ retryMs: 1000 }),
        ),
      { timeout: 4000 },
    );
    const cache = automationStore(db);
    await expect(cache.read(guildId)).rejects.toThrow();
    await expect(cache.read(guildId)).rejects.toThrow();
    const { input, reply } = request({ client: { ws: { ping: 33 } } });
    emitter.emit(Events.InteractionCreate, input);
    await vi.waitFor(() =>
      expect(reply).toHaveBeenCalledExactlyOnceWith({
        content: "33 ms",
        flags: MessageFlags.Ephemeral,
      }),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain("postgresql://");
  } finally {
    await detach();
    await close();
    await client.destroy();
    server.close();
  }
});
