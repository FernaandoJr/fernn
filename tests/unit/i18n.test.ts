import { Locale, MessageFlags, SlashCommandBuilder } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import { commands, registry } from "../../src/commands/registry.ts";
import { runPing } from "../../src/commands/ping.ts";
import { dispatcher } from "../../src/discord/client.ts";
import {
  catalogs,
  defaultLanguage,
  languages,
  resolveLanguage,
  translator,
} from "../../src/i18n/index.ts";

describe("idiomas e variantes", () => {
  it.each([
    ["pt-BR", "pt-BR"],
    ["pt-PT", "pt-BR"],
    ["pt", "pt-BR"],
    ["es-ES", "es-ES"],
    ["es-419", "es-ES"],
    ["es-MX", "es-ES"],
    ["en-GB", "en-US"],
    ["en-US", "en-US"],
    ["ES-es", "es-ES"],
    ["fr", "en-US"],
    [null, "en-US"],
    [undefined, "en-US"],
  ])("resolve %s para %s", (input, expected) => {
    expect(resolveLanguage(input)).toBe(expected);
  });

  it("seleciona formas de plural segundo a língua da mensagem", () => {
    const forms = { one: "singular", other: "plural" };
    expect(translator("pt-BR").plural(0, forms)).toBe("singular");
    expect(translator("es-419").plural(0, forms)).toBe("plural");
    expect(translator("en-GB").plural(1, forms)).toBe("singular");
    expect(translator("en-US").plural(2, forms)).toBe("plural");
    expect(translator("pt-BR").plural(1, { other: "geral" })).toBe("geral");
  });

  it("mantém a tradução de cada interação durante chamadas simultâneas", async () => {
    const dispatch = dispatcher(vi.fn());
    const requests = [
      [Locale.PortugueseBR, "Aguardando medição."],
      [Locale.SpanishLATAM, "Esperando la primera medición."],
      [Locale.SpanishES, "Esperando la primera medición."],
      [Locale.EnglishGB, "Waiting for the first measurement."],
      [Locale.French, "Waiting for the first measurement."],
    ] as const;
    await Promise.all(
      requests.map(async ([locale, expected]) => {
        const reply = vi.fn();
        await dispatch(
          { id: locale, commandName: "ping", deferred: false, replied: false, locale, reply },
          -1,
        );
        expect(reply).toHaveBeenCalledWith({ content: expected, flags: MessageFlags.Ephemeral });
      }),
    );
  });

  it("preserva o formato curto do ping em todos os idiomas do Discord", async () => {
    for (const locale of Object.values(Locale)) {
      const reply = vi.fn();
      await runPing({ locale, reply }, 43.6);
      expect(reply).toHaveBeenCalledWith({ content: "44 ms", flags: MessageFlags.Ephemeral });
    }
  });
});

describe("integridade dos catálogos", () => {
  const reference = catalogs[defaultLanguage];
  const fields = (text: string) =>
    [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!).sort();

  it.each(languages)("%s contém todas as mensagens e variáveis, sem chaves extras", (language) => {
    const catalog = catalogs[language];
    expect(Object.keys(catalog.messages).sort()).toEqual(Object.keys(reference.messages).sort());
    expect(Object.keys(catalog.commands).sort()).toEqual(Object.keys(reference.commands).sort());
    for (const key of Object.keys(reference.messages) as (keyof typeof reference.messages)[]) {
      const text = catalog.messages[key];
      expect(text.trim(), key).not.toBe("");
      expect(fields(text), key).toEqual(fields(reference.messages[key]));
      expect(text.replace(/\{\w+\}/g, ""), key).not.toMatch(/[{}]/);
    }
  });

  it.each(languages)("%s só contém comandos registrados e metadados válidos", (language) => {
    const names = Object.values<{ name: string; description: string }>(catalogs[language].commands);
    expect(names).toHaveLength(commands.payload.length);
    for (const entry of names) {
      expect(entry.name).toMatch(/^[-_\p{Ll}\p{Lo}\p{N}]{1,32}$/u);
      expect(entry.description.trim().length).toBeGreaterThan(0);
      expect(entry.description.length).toBeLessThanOrEqual(100);
      expect(
        commands.payload.some(
          (command) =>
            (command.name_localizations?.[language] ?? command.name) === entry.name &&
            (command.description_localizations?.[language] ?? command.description) ===
              entry.description,
        ),
      ).toBe(true);
    }
  });

  it("rejeita colisão entre nome traduzido e nome padrão", () => {
    const first = new SlashCommandBuilder()
      .setName("first")
      .setDescription("First")
      .setNameLocalization(Locale.PortugueseBR, "outro");
    const second = new SlashCommandBuilder().setName("outro").setDescription("Second");
    expect(() => registry([first, second].map((data) => ({ data, execute: runPing })))).toThrow(
      /duplicado em pt-BR/,
    );
  });
});
