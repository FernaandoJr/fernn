import { Locale, MessageFlags, SlashCommandBuilder } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import { commands, registry } from "../../src/commands/registry.ts";
import { runPing } from "../../src/commands/ping.ts";
import { dispatcher } from "../../src/interactions/dispatcher.ts";
import { request } from "../request.ts";
import {
  catalogs,
  defaultLanguage,
  languages,
  resolveLanguage,
  i18n,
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

  it("aplica as regras de plural do idioma ativo", () => {
    const sample = i18n.cloneInstance({ forkResourceStore: true, initAsync: false });
    for (const lng of languages) {
      sample.addResourceBundle(lng, "common", { example_one: "one", example_other: "other" });
    }
    for (const [lng, count, result] of [
      ["pt-BR", 0, "one"],
      ["es-ES", 0, "other"],
      ["en-US", 1, "one"],
      ["en-US", 2, "other"],
    ] as const) {
      // @ts-expect-error O catálogo temporário só existe neste teste.
      expect(sample.t("example", { lng, count })).toBe(result);
    }
  });

  it("avisa o idioma e a chave quando falta uma tradução em desenvolvimento", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // @ts-expect-error Simula um consumidor JavaScript com uma chave desconhecida.
    i18n.t("missingTestKey", { lng: "es-ES" });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("es-ES missing common.missingTestKey"),
    );
  });

  it.each([
    ["pt-BR", "12.345 ms"],
    ["en-US", "12,345 ms"],
    ["es-ES", "12.345 ms"],
  ])("formata números em %s", (lng, expected) => {
    expect(i18n.t("latencyInMilliseconds", { lng, ms: 12345 })).toBe(expected);
  });

  it("mantém a tradução de cada interação durante chamadas simultâneas", async () => {
    const dispatch = dispatcher(vi.fn());
    const requests = [
      [Locale.PortugueseBR, "Aguardando a primeira medição."],
      [Locale.SpanishLATAM, "Esperando la primera medición."],
      [Locale.SpanishES, "Esperando la primera medición."],
      [Locale.EnglishGB, "Waiting for the first measurement."],
      [Locale.French, "Waiting for the first measurement."],
    ] as const;
    await Promise.all(
      requests.map(async ([locale, expected]) => {
        const reply = vi.fn();
        await dispatch(request({ id: locale, user: { id: locale }, locale, reply }).input);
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
  it.each(languages)("%s contém todas as mensagens e variáveis", (lng) => {
    const catalog = catalogs[lng].common;
    const reference = catalogs[defaultLanguage].common;
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(reference).sort());
    for (const key of Object.keys(reference) as (keyof typeof reference)[]) {
      expect(catalog[key].trim()).not.toBe("");
      expect(catalog[key].match(/{{[^{}]+}}/g)?.sort()).toEqual(
        reference[key].match(/{{[^{}]+}}/g)?.sort(),
      );
    }
  });
  it.each(languages)("%s registra o nome e a descrição do ping", (lng) => {
    const target = commands.payload.find((command) => command.name === "ping")!;
    if (!("description" in target)) throw new Error("Esperava comando de barra");
    const name = target.name_localizations?.[lng] ?? target.name;
    const description = target.description_localizations?.[lng] ?? target.description;
    expect(name).toBe(catalogs[lng].common.pingCommand);
    expect(description).toBe(catalogs[lng].common.showLatency);
    expect(name).toMatch(/^[-_\p{Ll}\p{Lo}\p{N}]{1,32}$/u);
    expect(description.length).toBeLessThanOrEqual(100);
  });
  it("rejeita colisão entre nome traduzido e nome padrão", () => {
    const first = new SlashCommandBuilder()
      .setName("first")
      .setDescription("First")
      .setNameLocalization(Locale.PortugueseBR, "outro");
    const second = new SlashCommandBuilder().setName("outro").setDescription("Second");
    expect(() => registry([first, second].map((data) => ({ data, execute: vi.fn() })))).toThrow(
      i18n.t("duplicateLocalizedCommand", { locale: "pt-BR", name: "outro" }),
    );
  });
});
