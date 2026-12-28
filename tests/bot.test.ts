import assert from "node:assert/strict";
import { test } from "node:test";
import { GatewayIntentBits, InteractionContextType, MessageFlags } from "discord.js";
import { createClient } from "../src/client.ts";
import { ping, pingReply } from "../src/ping.ts";

test("o cliente solicita apenas o acesso básico aos servidores", async () => {
  const client = createClient();
  try {
    assert.equal(client.options.intents.bitfield, GatewayIntentBits.Guilds);
  } finally {
    await client.destroy();
  }
});

test("o comando é válido e restrito a servidores", () => {
  const data = ping.toJSON();
  assert.equal(data.name, "ping");
  assert.deepEqual(data.contexts, [InteractionContextType.Guild]);
});

test("a resposta é privada e usa a latência do Gateway", () => {
  assert.deepEqual(pingReply(42), {
    content: "Pong! Gateway em 42 ms.",
    flags: MessageFlags.Ephemeral,
  });
});

test("antes da primeira medição não exibe latência negativa", () => {
  assert.match(pingReply(-1).content, /Aguardando/);
});
