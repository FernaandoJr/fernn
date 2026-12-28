import {
  InteractionType as Type,
  ComponentType as Component,
  Locale,
  MessageFlags,
  Events,
  type ChatInputCommandInteraction,
} from "discord.js";
import { afterEach, it, expect, vi } from "vitest";
import { previewCommand, previewSpec } from "../../src/commands/preview.ts";
import { registry } from "../../src/commands/registry.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import { panels } from "../../src/ui/panels.ts";
import { createClient } from "../../src/discord/client.ts";
import { request } from "../request.ts";
import type { EventEmitter } from "node:events";

afterEach(() => vi.useRealTimers());
const privateV2 = MessageFlags.Ephemeral | MessageFlags.IsComponentsV2;
function control(mock: { mock: { calls: unknown[][] } }, action: string) {
  const payload = JSON.stringify(mock.mock.calls[0]);
  const match = [...payload.matchAll(/"custom_id":"([^"]+)"/g)].find(
    (item) => item[1]?.split(":")[3] === action,
  );
  if (!match?.[1]) throw Error("Controle ausente " + action);
  return match[1];
}
function click(customId: string, changes: Record<string, unknown> = {}) {
  const update = vi.fn(),
    showModal = vi.fn();
  const data = request({
    customId,
    type: Type.MessageComponent,
    componentType: Component.Button,
    channelId: "channel",
    message: { id: "m" },
    update,
    showModal,
    ...changes,
  });
  return { ...data, update, showModal };
}
function submit(customId: string, value: string) {
  return click(customId, {
    type: Type.ModalSubmit,
    isFromMessage: () => true,
    fields: { getTextInputValue: () => value },
  });
}
function previewRequest() {
  const data = request({ commandName: "panel", channelId: "channel" });
  data.reply.mockResolvedValue({ resource: { message: { id: "m" } } });
  return data;
}
async function fixture() {
  const log = vi.fn();
  const ui = panels(log);
  const dispatch = dispatcher(log, registry([previewCommand("guild", ui.open)]), ui.routes);
  const origin = previewRequest();
  await dispatch(origin.input);
  return { dispatch, origin, log };
}

it("abre o painel pelo cliente, usa os emojis da aplicação e restringe o comando ao servidor de teste", async () => {
  const log = vi.fn();
  const client = createClient(log, [], "guild");
  const emitter: EventEmitter = client;
  try {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Map([["1", { name: "fernn_info", id: "123456789012345678", available: true }]]),
      );
    emitter.emit(Events.ClientReady, {
      user: { id: "bot" },
      guilds: { cache: new Map() },
      application: { emojis: { fetch } },
    });
    await vi.waitFor(() => expect(log).toHaveBeenCalledWith("emojis.loaded", { count: 1 }));
    const wrong = request({ commandName: "panel", guildId: "other" });
    emitter.emit(Events.InteractionCreate, wrong.input);
    await vi.waitFor(() =>
      expect(wrong.reply).toHaveBeenCalledWith(
        expect.objectContaining({ content: "Esta ação não está disponível neste servidor." }),
      ),
    );
    const { input, reply } = previewRequest();
    emitter.emit(Events.InteractionCreate, input);
    await vi.waitFor(() => expect(reply).toHaveBeenCalledOnce());
    expect(JSON.stringify(reply.mock.calls)).toContain("<:fernn_info:123456789012345678>");
  } finally {
    await client.destroy();
  }
});
it("navega, escolhe um estilo, edita o texto e confirma sem salvar", async () => {
  const { dispatch, origin } = await fixture();
  expect(origin.reply).toHaveBeenCalledWith(
    expect.objectContaining({ flags: privateV2, withResponse: true }),
  );
  expect(JSON.stringify(origin.reply.mock.calls)).toContain("Página 1 de 4");
  const next = click(control(origin.reply, "next"));
  await dispatch(next.input);
  expect(JSON.stringify(next.update.mock.calls)).toContain("Prévia · Sucesso");
  const previous = click(control(next.update, "prev"));
  await dispatch(previous.input);
  expect(JSON.stringify(previous.update.mock.calls)).toContain("Página 1 de 4");
  const pick = click(control(previous.update, "pick"), {
    componentType: Component.StringSelect,
    values: ["3"],
  });
  await dispatch(pick.input);
  expect(JSON.stringify(pick.update.mock.calls)).toContain("Prévia · Erro");
  const edit = click(control(pick.update, "edit"));
  await dispatch(edit.input);
  const modalId = control(edit.showModal, "submit");
  expect(modalId.length).toBeLessThanOrEqual(100);
  const invalid = submit(modalId, "   ");
  await dispatch(invalid.input);
  expect(invalid.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: privateV2 }));
  const changed = submit(modalId, "Olá @everyone <@123>");
  await dispatch(changed.input);
  expect(JSON.stringify(changed.update.mock.calls)).toContain("Olá");
  expect(JSON.stringify(changed.update.mock.calls)).not.toContain("@everyone");
  expect(changed.update).toHaveBeenCalledWith(
    expect.objectContaining({ allowedMentions: { parse: [] } }),
  );
  const finish = click(control(changed.update, "confirm"));
  await dispatch(finish.input);
  expect(JSON.stringify(finish.update.mock.calls)).toContain("Nada foi salvo");
  expect(JSON.stringify(finish.update.mock.calls)).not.toContain("custom_id");
  const replay = click(control(changed.update, "confirm"));
  await dispatch(replay.input);
  expect(replay.update).not.toHaveBeenCalled();
  expect(replay.reply).toHaveBeenCalledOnce();
  expect(origin.editReply).not.toHaveBeenCalled();
});
it("bloqueia cliques de terceiros ou de outra mensagem, canal e servidor", async () => {
  const { origin, dispatch } = await fixture();
  for (const changes of [
    { user: { id: "x" } },
    { guildId: "x" },
    { channelId: "x" },
    { message: { id: "x" } },
  ]) {
    const denied = click(control(origin.reply, "confirm"), changes);
    await dispatch(denied.input);
    expect(denied.update).not.toHaveBeenCalled();
    expect(JSON.stringify(denied.reply.mock.calls)).toContain("Só quem abriu");
  }
  const cancel = click(control(origin.reply, "cancel"));
  await dispatch(cancel.input);
  expect(JSON.stringify(cancel.update.mock.calls)).toContain("Ação cancelada");
});
it("rejeita uma revisão antiga, seleções inválidas, cliques concorrentes e formulários adulterados", async () => {
  const { origin, dispatch } = await fixture();
  const next = control(origin.reply, "next");
  for (const item of [
    click(control(origin.reply, "prev")),
    click(next + ":bad"),
    click(next.replace("next", "unknown")),
    click(next, { componentType: Component.RoleSelect }),
    click(control(origin.reply, "pick"), { componentType: Component.StringSelect, values: ["7"] }),
    click(control(origin.reply, "pick"), { componentType: Component.StringSelect, values: ["00"] }),
    submit(next.replace("next", "submit:forged"), "data"),
  ]) {
    await dispatch(item.input);
    expect(item.reply).toHaveBeenCalledOnce();
    expect(item.update).not.toHaveBeenCalled();
  }
  const first = click(next),
    second = click(next, { id: "another" });
  const gate = Promise.withResolvers<void>();
  first.update.mockReturnValue(gate.promise);
  const pending = dispatch(first.input);
  await dispatch(second.input);
  gate.resolve();
  await pending;
  expect(first.update).toHaveBeenCalledOnce();
  expect(second.reply).toHaveBeenCalledOnce();
  const stale = click(next);
  await dispatch(stale.input);
  expect(stale.reply).toHaveBeenCalledOnce();
  const done = click(control(first.update, "confirm"));
  await dispatch(done.input);
  expect(JSON.stringify(done.update.mock.calls)).toContain("Tudo pronto");
});
it.each([true, false])(
  "expira a mensagem, remove os controles e recusa cliques tardios mesmo se a edição falhar (%s)",
  async (fail) => {
    vi.useFakeTimers();
    const { origin, dispatch, log } = await fixture();
    if (fail) origin.editReply.mockRejectedValue(new Error("private"));
    await vi.advanceTimersByTimeAsync(300000);
    expect(JSON.stringify(origin.editReply.mock.calls)).toContain("painel expirou");
    expect(JSON.stringify(origin.editReply.mock.calls)).not.toContain("custom_id");
    if (fail) expect(log).toHaveBeenCalledWith("panel.expire_failed", { error: "Error" });
    const late = click(control(origin.reply, "next"));
    await dispatch(late.input);
    expect(late.update).not.toHaveBeenCalled();
    expect(late.reply).toHaveBeenCalledOnce();
  },
);
it("suporta uma confirmação simples sem seletor ou modal e valida o prazo", async () => {
  const ui = panels(vi.fn());
  const { input, reply } = previewRequest();
  const spec = previewSpec(Locale.PortugueseBR);
  if (input.type !== Type.ApplicationCommand) throw Error();
  const origin = input as ChatInputCommandInteraction;
  await expect(ui.open(origin, spec, 900000)).rejects.toThrow();
  await ui.open(origin, { pages: spec.pages.slice(0, 1), confirm: spec.confirm });
  expect(JSON.stringify(reply.mock.calls)).not.toContain(":edit");
  expect(JSON.stringify(reply.mock.calls)).not.toContain(":next");
});

it("descarta o modal aberto em uma revisão anterior", async () => {
  const { origin, dispatch } = await fixture();
  const edit = click(control(origin.reply, "edit"));
  await dispatch(edit.input);
  const next = click(control(origin.reply, "next"));
  await dispatch(next.input);
  const stale = submit(control(edit.showModal, "submit"), "private");
  await dispatch(stale.input);
  expect(stale.update).not.toHaveBeenCalled();
  expect(stale.reply).toHaveBeenCalledOnce();
  expect(JSON.stringify(stale.reply.mock.calls)).not.toContain("private");
});

it("aguarda a edição em andamento antes de substituir o painel expirado", async () => {
  vi.useFakeTimers();
  const { origin, dispatch } = await fixture();
  const next = click(control(origin.reply, "next"));
  const gate = Promise.withResolvers<void>();
  next.update.mockReturnValue(gate.promise);
  const pending = dispatch(next.input);
  await vi.advanceTimersByTimeAsync(300000);
  expect(origin.editReply).not.toHaveBeenCalled();
  gate.resolve();
  await pending;
  expect(origin.editReply).toHaveBeenCalledOnce();
});
