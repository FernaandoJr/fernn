import { ComponentType as Component, Locale, MessageFlags, ButtonStyle } from "discord.js";
import { expect, it } from "vitest";
import { languages } from "../../src/i18n/index.ts";
import { previewSpec } from "../../src/commands/preview.ts";
import {
  theme,
  button,
  buttons,
  card,
  modal,
  selection,
  confirmation,
  pagination,
  titles,
} from "../../src/ui/components.ts";

const lng = Locale.PortugueseBR;
const example = { tone: "info", body: "Hello" } as const;
const icons = new Map<string, string>();
it.each(languages)("gera cartões e controles válidos em %s", (language) => {
  const spec = previewSpec(language);
  const labels = titles(language);
  expect(spec.pages).toHaveLength(4);
  for (const [index, page] of spec.pages.entries()) {
    const style = page.tone === "info" ? undefined : theme[page.tone];
    const payload = card(
      language,
      page,
      new Map([[style?.emoji ?? "fernn_info", "123456789012345678"]]),
      [pagination(language, "pg:", index, 4), confirmation(language, "ok:")],
    );
    expect(payload.flags).toBe(MessageFlags.IsComponentsV2);
    expect(payload).not.toHaveProperty("content");
    expect(payload).not.toHaveProperty("embeds");
    expect(payload.allowedMentions.parse).toEqual([]);
    const [box] = payload.components;
    expect(box).toMatchObject({ type: Component.Container });
    expect(box!.components[0]).toMatchObject({
      type: Component.TextDisplay,
    });
    expect(JSON.stringify(box!.components[0])).toContain(labels[page.tone]);
    if (style) {
      expect(box?.accent_color).toBe(style.accent);
      expect(JSON.stringify(box)).toContain("<:" + style.emoji + ":123456789012345678>");
    } else {
      expect(box).not.toHaveProperty("accent_color");
      expect(box?.components[0]).toMatchObject({ content: "## " + page.title });
      expect(JSON.stringify(box)).not.toMatch(/fernn_info|ℹ/);
    }
    expect(box!.components[3]).toMatchObject({
      type: Component.ActionRow,
      components: [{ disabled: index === 0 }, { disabled: index === 3 }],
    });
    expect(box!.components[4]).toMatchObject({
      components: [{ style: ButtonStyle.Success }, { style: ButtonStyle.Secondary }],
    });
  }
  const form = modal("form", spec.form!);
  expect(form.components[0]).toMatchObject({
    type: Component.Label,
    component: { type: Component.TextInput, custom_id: "note", max_length: 500 },
  });
});
it("exibe só a mensagem quando não existe título e preserva o ícone de aviso", () => {
  const box = card(lng, example, icons).components[0]!;
  expect(box.components).toEqual([expect.objectContaining({ content: example.body })]);
  expect(box).not.toHaveProperty("accent_color");
  expect(
    card(lng, { ...example, tone: "warning" }, icons).components[0]?.components[0],
  ).toMatchObject({ content: "## ⚠️  Aviso" });
});
it("aceita os limites dos controles", () => {
  const choices = Array.from({ length: 25 }, (_, i) => ({
    value: String(i),
    label: "a".repeat(100),
    description: "b".repeat(100),
  }));
  expect(selection("s".repeat(100), "x".repeat(150), choices).toJSON().components).toHaveLength(1);
  expect(
    buttons(...Array.from({ length: 5 }, (_, i) => button(String(i), "a".repeat(80)))).toJSON()
      .components,
  ).toHaveLength(5);
  const fields = Array.from({ length: 5 }, (_, i) => ({
    key: String(i),
    label: "a".repeat(45),
    max: 4000,
  }));
  expect(modal("input", { button: "Ok", title: "x".repeat(45), fields }).components).toHaveLength(
    5,
  );
});
const choice = { label: "option", value: "1" };
const field = { key: "id", label: "input", max: 100 };
const form = { title: "test", button: "edit", fields: [field] };
it.each([
  () => button("a".repeat(101), "test"),
  () => button("test", "a".repeat(81)),
  () => buttons(),
  () => buttons(...Array.from({ length: 6 }, (_, i) => button(String(i), "ok"))),
  () => selection("menu", "pick", []),
  () => selection("menu", "pick", [choice, choice]),
  () =>
    selection(
      "menu",
      "pick",
      Array.from({ length: 26 }, (_, i) => ({ ...choice, value: String(i) })),
    ),
  () => selection("menu", "pick", [{ ...choice, description: "x".repeat(101) }]),
  () => pagination(lng, "pg:", 3, 3),
  () => modal("id", { ...form, fields: [] }),
  () => modal("id", { ...form, fields: [field, field] }),
  () =>
    modal("id", {
      ...form,
      fields: Array.from({ length: 6 }, (_, i) => ({ ...field, key: String(i) })),
    }),
  () => modal("id", { ...form, fields: [{ ...field, max: 4001 }] }),
  () => modal("id", { ...form, title: "x".repeat(46) }),
  () => card(lng, { ...example, body: " ".repeat(2) }, icons),
  () => card(lng, { ...example, body: "x".repeat(4001) }, icons),
  () => card(lng, example, icons, [buttons(button("dup", "a")), buttons(button("dup", "b"))]),
  () =>
    card(
      lng,
      example,
      icons,
      Array.from({ length: 7 }, (_, i) =>
        buttons(...Array.from({ length: 5 }, (_, j) => button(i + "-" + j, "ok"))),
      ),
    ),
])("rejeita uma interface inválida antes de enviar %#", (build) => {
  expect(build).toThrow();
});
