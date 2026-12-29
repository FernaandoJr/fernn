import {
  ApplicationCommandType,
  ComponentType as Component,
  InteractionType,
  Locale,
  type Interaction,
} from "discord.js";
import { vi } from "vitest";

export function request(fields: Record<string, unknown> = {}) {
  const reply = vi.fn(),
    editReply = vi.fn(),
    followUp = vi.fn(),
    respond = vi.fn();
  const mock = {
    id: "1",
    user: { id: "user" },
    guildId: "guild",
    locale: Locale.PortugueseBR,
    type: InteractionType.ApplicationCommand,
    commandType: ApplicationCommandType.ChatInput,
    commandName: "ping",
    client: { ws: { ping: -1 } },
    options: { getSubcommandGroup: () => null, getSubcommand: () => null },
    reply,
    editReply,
    followUp,
    respond,
    deferred: false,
    replied: false,
    responded: false,
    ...fields,
  };
  return { input: mock as unknown as Interaction, reply, editReply, followUp, respond };
}

export function control(mock: { mock: { calls: unknown[][] } }, action: string) {
  const payload = JSON.stringify(mock.mock.calls[0]);
  const match = [...payload.matchAll(/"custom_id":"([^"]+)"/g)].find(
    (item) => item[1]?.split(":")[3] === action,
  );
  if (!match?.[1]) throw Error("Controle ausente " + action);
  return match[1];
}
export function click(customId: string, changes: Record<string, unknown> = {}) {
  const update = vi.fn(),
    showModal = vi.fn();
  const data = request({
    customId,
    type: InteractionType.MessageComponent,
    componentType: Component.Button,
    channelId: "channel",
    message: { id: "m" },
    deferUpdate: vi.fn(),
    update,
    showModal,
    ...changes,
  });
  return { ...data, update, showModal };
}
