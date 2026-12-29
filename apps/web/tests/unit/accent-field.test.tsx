// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import AccentField from "@/features/profile/accent-field";
import pt from "../../messages/pt-BR/common.json" with { type: "json" };

afterEach(cleanup);

function renderAccent(value: string | null) {
  const change = vi.fn();
  render(
    <NextIntlClientProvider locale="pt-BR" messages={pt}>
      <AccentField value={value} fallback="#7ff7cd" onChange={change} />
    </NextIntlClientProvider>,
  );
  return { input: screen.getByLabelText(pt.accent), change };
}

it.each([
  ["#f12", "#ff1122"],
  ["#ff112244", "#ff1122"],
  ["rgba(255, 17, 34, 0.4)", "#ff1122"],
  ["hsl(120 100% 50%)", "#00ff00"],
  ["oklch(100% 0 0)", "#ffffff"],
  ["tomato", "#ff6347"],
])("commits %s as an opaque RGB color without submitting the form", (text, hex) => {
  const { input, change } = renderAccent(null);
  expect(change).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: text } });
  expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
  expect(change).toHaveBeenCalledExactlyOnceWith(hex);
});

it("keeps the last color after invalid input and resets the override to null", () => {
  const { input, change } = renderAccent("#ff1122");
  fireEvent.change(input, { target: { value: "???" } });
  fireEvent.blur(input);
  expect((input as HTMLInputElement).value).toBe("#FF1122");
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: pt.auto }));
  expect(change).toHaveBeenCalledExactlyOnceWith(null);
});
