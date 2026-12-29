import {
  ApplicationCommandType as Type,
  ContextMenuCommandBuilder,
  InteractionType,
  SlashCommandBuilder,
} from "discord.js";
import { it, expect, vi } from "vitest";
import { registry } from "../../src/commands/registry.ts";
import { ping } from "../../src/commands/ping.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import { plan } from "../../src/cli/plan.ts";
import { request } from "../request.ts";

const context = (type: Type.User | Type.Message) =>
  new ContextMenuCommandBuilder().setName("ping").setType(type);
it("distingue barra, usuário e mensagem com o mesmo nome na execução e na publicação", async () => {
  const slash = vi.fn(),
    user = vi.fn(),
    message = vi.fn();
  const registered = registry([
    { data: ping, execute: slash },
    { kind: "user", data: context(Type.User), execute: user },
    { kind: "message", data: context(Type.Message), execute: message },
  ]);
  const dispatch = dispatcher(vi.fn(), registered);
  for (const [commandType, handler] of [
    [Type.ChatInput, slash],
    [Type.User, user],
    [Type.Message, message],
  ] as const) {
    const { input } = request({ commandType });
    await dispatch(input);
    expect(handler).toHaveBeenCalledExactlyOnceWith(input, undefined);
  }
  const commands = registered.payload.map((raw, i) => ({
    id: String(i),
    name: raw.name,
    type: raw.type ?? Type.ChatInput,
    raw: { ...raw },
  }));
  const scope = { guild: null, commands };
  expect(plan([scope], "diff", registered.payload)).toEqual([]);
  commands.pop();
  expect(plan([scope], "diff", registered.payload)).toEqual([
    { kind: "publish", guild: null, command: registered.payload[2] },
  ]);
  expect(plan([scope], "diff", [ping.toJSON()])).toEqual([
    { kind: "delete", guild: null, command: commands[1] },
  ]);
});

function search() {
  return new SlashCommandBuilder()
    .setName("find")
    .setDescription("Find")
    .addSubcommand((sub) => sub.setName("recent").setDescription("Recent"))
    .addSubcommandGroup((group) =>
      group
        .setName("by")
        .setDescription("By")
        .addSubcommand((sub) =>
          sub
            .setName("title")
            .setDescription("Title")
            .addStringOption((opt) =>
              opt.setName("query").setDescription("Query").setAutocomplete(true),
            ),
        ),
    );
}
function find(group: string | null, sub: string, focus?: string) {
  return request({
    type: focus
      ? InteractionType.ApplicationCommandAutocomplete
      : InteractionType.ApplicationCommand,
    commandName: "find",
    options: {
      getSubcommandGroup: () => group,
      getSubcommand: () => sub,
      getFocused: () => ({ name: focus }),
    },
  });
}
function routes() {
  const recent = vi.fn(),
    title = vi.fn(),
    suggest = vi.fn().mockResolvedValue([]),
    validate = vi.fn().mockResolvedValue(true);
  const subcommands = {
    recent: { execute: recent },
    "by title": {
      execute: title,
      autocomplete: { query: suggest },
      validateAutocomplete: validate,
    },
  };
  const log = vi.fn();
  const dispatch = dispatcher(log, registry([{ data: search(), subcommands }]));
  return { dispatch, log, subcommands, recent, title, suggest, validate };
}
it("encaminha subcomandos diretos e agrupados somente para o caminho exato", async () => {
  const { dispatch, recent, title } = routes();
  await dispatch(find(null, "recent").input);
  await dispatch(find("by", "title").input);
  const invalid = find(null, "title");
  await dispatch(invalid.input);
  expect(recent).toHaveBeenCalledOnce();
  expect(title).toHaveBeenCalledOnce();
  expect(invalid.reply).toHaveBeenCalledWith(
    expect.objectContaining({ content: "Esta ação não está mais disponível." }),
  );
});
it("limita as sugestões e não executa o comando durante o autocomplete", async () => {
  const { dispatch, suggest, title } = routes();
  const choices = Array.from({ length: 30 }, (_, i) => ({ name: String(i), value: String(i) }));
  suggest.mockResolvedValue(choices);
  const { input, respond } = find("by", "title", "query");
  await dispatch(input);
  expect(respond).toHaveBeenCalledExactlyOnceWith(choices.slice(0, 25));
  expect(title).not.toHaveBeenCalled();
});
it("responde sem sugestões em caso de recusa, opção desconhecida ou erro", async () => {
  const { dispatch, validate, suggest, log } = routes();
  validate.mockResolvedValueOnce(false);
  suggest.mockRejectedValueOnce(new Error("private"));
  for (const key of ["query", "constructor", "query"]) {
    const { input, respond } = find("by", "title", key);
    await dispatch(input);
    expect(respond).toHaveBeenCalledExactlyOnceWith([]);
  }
  expect(suggest).toHaveBeenCalledOnce();
  expect(log).toHaveBeenCalledWith("autocomplete.failed", { command: "find", error: "Error" });
});
it("não repete o autocomplete se a resposta já foi enviada ou falhou", async () => {
  const { dispatch, log } = routes();
  const { input, respond } = find("by", "title", "query");
  respond.mockRejectedValueOnce(new Error("erro"));
  await dispatch(input);
  Object.assign(input, { responded: true });
  await dispatch(input);
  expect(respond).toHaveBeenCalledOnce();
  expect(log).toHaveBeenCalledWith("response.failed", { error: "Error" });
});
it("rejeita registro que não corresponde ao tipo, caminho ou opção declarados", () => {
  const { subcommands } = routes();
  const execute = vi.fn();
  expect(() => registry([{ kind: "message", data: context(Type.User), execute }])).toThrow();
  expect(() => registry([{ data: search(), execute }])).toThrow();
  expect(() => registry([{ data: search(), subcommands: {} }])).toThrow();
  expect(() =>
    registry([{ data: search(), subcommands: { recent: { execute }, "by title": { execute } } }]),
  ).toThrow();
  expect(() =>
    registry([
      {
        data: search(),
        subcommands: { ...subcommands, "by title": { execute, autocomplete: { other: vi.fn() } } },
      },
    ]),
  ).toThrow();
  expect(() =>
    registry([
      {
        data: search().addSubcommand((sub) => sub.setName("recent").setDescription("Duplicate")),
        subcommands,
      },
    ]),
  ).toThrow();
});
it.each([-1, 0.5, NaN, 2 ** 31])("rejeita intervalo inválido %s", (cooldownMs) => {
  expect(() => registry([{ data: ping, execute: vi.fn(), cooldownMs }])).toThrow();
});

it("ignora padrões opcionais em subcomandos e detecta mudança de autocomplete", () => {
  const definition = search().toJSON();
  const raw = {
    ...definition,
    options: [
      { type: 1, name: "recent", description: "Recent", name_localizations: null },
      {
        type: 2,
        name: "by",
        description: "By",
        options: [
          {
            type: 1,
            name: "title",
            description: "Title",
            options: [
              {
                type: 3,
                name: "query",
                description: "Query",
                required: false,
                autocomplete: true,
                description_localizations: null,
              },
            ],
          },
        ],
      },
    ],
  };
  const scopes = [
    { guild: null, commands: [{ id: "1", type: Type.ChatInput, name: "find", raw }] },
  ];
  expect(plan(scopes, "diff", [definition])).toEqual([]);
  raw.options[1]!.options![0]!.options[0]!.autocomplete = false;
  expect(plan(scopes, "diff", [definition])).toEqual([
    { kind: "publish", guild: null, command: definition },
  ]);
});

it("rejeita opções comuns misturadas com subcomandos", () => {
  const raw = search().toJSON();
  raw.options?.push({ type: 3, name: "extra", description: "Extra" });
  expect(() =>
    registry([{ data: { toJSON: () => raw }, subcommands: routes().subcommands }]),
  ).toThrow();
});
