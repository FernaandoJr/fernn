import { ApplicationCommandType, InteractionType, Locale, type Interaction } from "discord.js";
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
