import {
  ComponentType as Component,
  Events,
  InteractionType as Type,
  MessageFlags,
} from "discord.js";
import { afterEach, it, expect, vi } from "vitest";
import { createClient } from "../../src/discord/client.ts";
import { eventManager } from "../../src/discord/events.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import { componentRoutes, parseCustomId } from "../../src/interactions/routes.ts";
import { request } from "../request.ts";

afterEach(() => {
  vi.useRealTimers();
});

function button(customId = "confirm:123") {
  return request({ type: Type.MessageComponent, componentType: Component.Button, customId });
}

it("separa botões, seletores, opções de menu e modais com o mesmo identificador", async () => {
  const click = vi.fn(),
    select = vi.fn(),
    menu = vi.fn(),
    modal = vi.fn();
  const dispatch = dispatcher(
    vi.fn(),
    undefined,
    componentRoutes({
      button: [{ id: "choose", execute: click }],
      select: [{ id: "choose", execute: select }],
      menu: [{ id: "choose", execute: menu }],
      modal: [{ id: "choose", execute: modal }],
    }),
  );
  for (const [componentType, handler] of [
    [Component.Button, click],
    [Component.MenuActionItem, menu],
    [Component.StringSelect, select],
    [Component.RoleSelect, select],
    [Component.ChannelSelect, select],
    [Component.MentionableSelect, select],
    [Component.UserSelect, select],
    [undefined, modal],
  ] as const) {
    const { input } = request({
      type: componentType === undefined ? Type.ModalSubmit : Type.MessageComponent,
      componentType,
      customId: "choose:12:34",
    });
    await dispatch(input);
    expect(handler).toHaveBeenLastCalledWith(input, "12:34");
  }
  expect(select).toHaveBeenCalledTimes(5);
  expect(click).toHaveBeenCalledOnce();
  expect(menu).toHaveBeenCalledOnce();
  expect(modal).toHaveBeenCalledOnce();
});
it("rejeita identificadores inválidos e duplicados no registro", () => {
  const entry = { id: "confirm", execute: vi.fn() };
  expect(() => componentRoutes({ button: [entry, entry] })).toThrow();
  expect(() => componentRoutes({ select: [{ ...entry, id: "bad:id" }] })).toThrow();
  expect(parseCustomId("a".repeat(100))).toEqual({ key: "a".repeat(100), data: "" });
});
it.each(["", ":1", "?invalid", "a".repeat(101), "removed"])(
  "informa em privado que a ação %s está indisponível",
  async (id) => {
    const { input, reply } = button(id);
    await dispatcher(vi.fn())(input);
    expect(reply).toHaveBeenCalledExactlyOnceWith({
      content: "Esta ação não está mais disponível.",
      flags: MessageFlags.Ephemeral,
    });
  },
);
it("valida antes de reservar o intervalo e não permite contorná-lo mudando os dados", async () => {
  const execute = vi.fn();
  const dispatch = dispatcher(
    vi.fn(),
    undefined,
    componentRoutes({
      button: [
        {
          id: "confirm",
          cooldownMs: 3000,
          validate: async (input, data) => input.user.id === data.split(":")[0],
          execute,
        },
      ],
    }),
  );
  const denied = button();
  await dispatch(denied.input);
  expect(denied.reply).toHaveBeenCalledWith({
    flags: MessageFlags.Ephemeral,
    content: "Você não pode usar esta ação.",
  });
  const allowed = button("confirm:user:1"),
    blocked = button("confirm:user:2");
  Object.assign(blocked.input, { id: "2" });
  await Promise.all([dispatch(allowed.input), dispatch(blocked.input)]);
  expect(execute).toHaveBeenCalledExactlyOnceWith(allowed.input, "user:1");
  expect(blocked.reply).toHaveBeenCalledWith({
    flags: MessageFlags.Ephemeral,
    content: "Aguarde 3 s para tentar novamente.",
  });
});
it("isola o cooldown do ping por pessoa e servidor e libera no prazo", async () => {
  vi.useFakeTimers();
  const dispatch = dispatcher(vi.fn());
  for (const fields of [{}, { user: { id: "another" } }, { guildId: "another" }]) {
    const { input, reply } = request(fields);
    await dispatch(input);
    expect(reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: "Aguardando a primeira medição." }),
    );
  }
  vi.advanceTimersByTime(1300);
  const blocked = request({ locale: "es-419" });
  await dispatch(blocked.input);
  expect(blocked.reply).toHaveBeenCalledWith({
    flags: MessageFlags.Ephemeral,
    content: "Espera 1 s antes de volver a intentarlo.",
  });
  vi.advanceTimersByTime(700);
  expect(vi.getTimerCount()).toBe(0);
  const ready = request({ client: { ws: { ping: 42 } } });
  await dispatch(ready.input);
  expect(ready.reply).toHaveBeenCalledWith({ content: "42 ms", flags: MessageFlags.Ephemeral });
});
it.each(["new", "deferred", "public", "replied"])(
  "trata falhas conforme o estado da resposta (%s)",
  async (state) => {
    const log = vi.fn();
    const dispatch = dispatcher(
      log,
      undefined,
      componentRoutes({
        button: [
          {
            id: "confirm",
            execute: (input) => {
              Object.assign(input, {
                deferred: state === "deferred" || state === "public",
                ephemeral: state === "deferred",
                replied: state === "replied",
              });
              throw new Error("private");
            },
          },
        ],
      }),
    );
    const { input, reply, editReply, followUp } = button("confirm:private");
    await dispatch(input);
    expect(log).toHaveBeenCalledExactlyOnceWith("interaction.failed", { error: "Error" });
    const content = "Algo deu errado. Tente novamente.";
    if (state === "new")
      expect(reply).toHaveBeenCalledWith({ content, flags: MessageFlags.Ephemeral });
    if (state === "deferred") expect(editReply).toHaveBeenCalledWith({ content });
    if (state === "public")
      expect(followUp).toHaveBeenCalledWith({ content, flags: MessageFlags.Ephemeral });
    expect([reply, editReply, followUp].flatMap((fn) => fn.mock.calls)).toHaveLength(
      state === "replied" ? 0 : 1,
    );
  },
);
it("captura erros síncronos e assíncronos e permite remover listeners individualmente ou em conjunto", async () => {
  const log = vi.fn();
  const client = createClient(log);
  const manager = eventManager(client, log);
  const once = vi.fn(() => {
    throw new Error("private");
  });
  const recurring = vi.fn().mockRejectedValue({ code: 500 });
  const extra = vi.fn();
  manager.listen(Events.Warn, once, true);
  const remove = manager.listen(Events.Warn, recurring);
  manager.listen(Events.Warn, extra);
  client.emit(Events.Warn, "one");
  remove();
  client.emit(Events.Warn, "two");
  manager.dispose();
  client.emit(Events.Warn, "three");
  await client.destroy();
  expect(once).toHaveBeenCalledOnce();
  expect(recurring).toHaveBeenCalledOnce();
  expect(extra).toHaveBeenCalledTimes(2);
  expect(log).toHaveBeenCalledWith("event.failed", { event: Events.Warn, error: "Error" });
  expect(log).toHaveBeenCalledWith("event.failed", {
    event: Events.Warn,
    error: "UnknownError",
    code: 500,
  });
});
