import { afterEach, expect, it, vi } from "vitest";
import { filters, defaults, parseList, inspectText, traffic } from "../../src/discord/filters.ts";
import { createClient } from "../../src/discord/client.ts";
import { GatewayIntentBits } from "discord.js";
afterEach(() => vi.useRealTimers());

const config = {
  ...defaults(),
  filters: [...filters],
  domains: ["example.org", "xn--exmple-cua.org"],
  words: ["pao", "frase proibida"],
};
it.each([
  ["PÃO!", ["words"]],
  ["frase... PROIBIDA", ["words"]],
  ["paodequeijo", []],
  ["https://sub.example.org/caminho", ["links", "domains"]],
  ["exämple.org", ["links", "domains"]],
  ["<https://EXAMPLE.ORG/?x>", ["links", "domains"]],
  ["naoexample.org", ["links"]],
  ["email@example.org", []],
  ["example.org.evil.com", ["links"]],
  ["example.org.com", ["links"]],
  ["[oi](https://discord.gg/abc)", ["links", "invite"]],
  ["discord.gg/abc discord.gg/test", ["links", "invite"]],
  ["dis\u200bcord.com/invite/abc", ["links", "invite"]],
  ["discordapp.com/invite/code", ["links", "invite"]],
  ["discord.gg", ["links"]],
  ["discord.gg.evil.com/abc", ["links"]],
  ["https://discord.com/channels/111/222", ["links"]],
  ["ABC", []],
  ["ABCDEFGHIjkl", ["caps"]],
  ["ABCDEFGHijkl", []],
  ["", []],
  ["<:TESTE:123>".repeat(10), []],
  ["🇧🇷👨‍👩‍👦👍🏽".repeat(3) + "<a:test:123>⚽", ["emoji"]],
  ["👍".repeat(10), []],
  ["👍".repeat(11), ["emoji"]],
  ["0123456789012345", []],
] as const)("classifica %s", (text, expected) => {
  expect(inspectText(config, text)).toEqual(expected);
  expect(inspectText(defaults(), text)).toEqual([]);
});
it("normaliza as listas e rejeita entradas inválidas", () => {
  expect(parseList("domains", "Example.org.\nEXAMPLE.org\nexämple.org")).toEqual([
    "example.org",
    "xn--exmple-cua.org",
  ]);
  expect(parseList("words", "  Pão\npao\n\nFrase!  PROIBIDA")).toEqual(["pao", "frase proibida"]);
  for (const input of [
    "site",
    "https://example.org",
    "site.com/path",
    "x..org",
    "@everyone",
    "-a.org",
    "*.com",
  ])
    expect(parseList("domains", input)).toBeUndefined();
  expect(parseList("words", "!")).toBeUndefined();
  expect(parseList("words", "t".repeat(81))).toBeUndefined();
  expect(
    parseList("words", Array.from({ length: 51 }, (_, i) => String(i)).join("\n")),
  ).toBeUndefined();
  expect(parseList("words", "")).toEqual([]);
});
it("isola usuários, servidores e revisões sem contar duas vezes mensagens editadas", () => {
  vi.useFakeTimers();
  const hit = traffic();
  const c = { ...config, limits: { ...config.limits, flood: 3 } };
  expect(hit("a", 1, c, "1", "OI", false)).toEqual([]);
  expect(hit("a", 1, c, "1", "OI", false)).toBeUndefined();
  expect(hit("a", 1, c, "2", " oi", false)).toEqual([]);
  expect(hit("a", 1, c, "2", " oi", true)).toEqual([]);
  expect(hit("b", 1, c, "3", "oi", false)).toEqual([]);
  expect(hit("a", 1, c, "3", "oi", false)).toEqual(["flood", "repeat"]);
  expect(hit("a", 2, c, "4", "oi", false)).toEqual([]);
  vi.advanceTimersByTime(10000);
  expect(hit("a", 2, c, "5", "oi", false)).toEqual([]);
  expect(hit("a", 2, c, "6", "oi", false)).toEqual(["repeat"]);
  vi.advanceTimersByTime(40000);
  expect(hit("a", 2, c, "7", "oi", false)).toEqual([]);
  expect(hit("a", 2, c, "8", "", false)).toEqual([]);
  expect(hit("a", 2, c, "9", "", false)).toEqual(["flood"]);
});
it("solicita conteúdo apenas com configuração explícita", async () => {
  for (const messageContent of [true, false]) {
    const client = createClient(vi.fn(), [], undefined, { messageContent });
    expect(client.options.intents.has(GatewayIntentBits.MessageContent)).toBe(messageContent);
    await client.destroy();
  }
});
