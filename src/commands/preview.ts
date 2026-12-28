import { escapeMarkdown, type ChatInputCommandInteraction } from "discord.js";
import { localizedCommand } from "../i18n/discord.ts";
import { i18n, interactionLanguage, type Language } from "../i18n/index.ts";
import { titles, type Tone } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";

export const preview = localizedCommand((lng) => ({
  name: i18n.t("panelCommand", { lng }),
  description: i18n.t("panelDescription", { lng }),
}));

export function previewSpec(lng: Language) {
  const labels = titles(lng);
  const samples: Record<Tone, string> = {
    info: i18n.t("previewInfo", { lng }),
    success: i18n.t("previewSuccess", { lng }),
    warning: i18n.t("previewWarning", { lng }),
    error: i18n.t("previewError", { lng }),
  };
  const tones: Tone[] = ["info", "success", "warning", "error"];
  const pages = tones.map((tone) => ({
    tone,
    label: labels[tone],
    title: i18n.t("previewTitle", { lng, status: labels[tone] }),
    body: samples[tone],
  }));
  const custom = (values: ReadonlyMap<string, string>) =>
    escapeMarkdown(values.get("note") ?? "")
      .replaceAll("@", "@\u200b")
      .replaceAll("<", "‹");
  return {
    pages,
    picker: i18n.t("chooseStatus", { lng }),
    form: {
      title: i18n.t("editPreview", { lng }),
      button: i18n.t("editText", { lng }),
      fields: [
        {
          key: "note",
          label: i18n.t("sampleText", { lng }),
          paragraph: true,
          max: 500,
          placeholder: i18n.t("typeSample", { lng }),
        },
      ],
      preview: custom,
    },
    confirm: (index, values) => ({
      ...pages[index]!,
      body:
        (values.size ? custom(values) : pages[index]!.body) +
        "\n\n-# " +
        i18n.t("previewComplete", { lng }),
    }),
  } satisfies Panel;
}

export function previewCommand(
  guildId: string,
  open: (input: ChatInputCommandInteraction, spec: Panel) => Promise<void>,
) {
  return {
    data: preview,
    access: { guildIds: [guildId] },
    cooldownMs: 3000,
    execute: (input: ChatInputCommandInteraction) =>
      open(input, previewSpec(interactionLanguage(input))),
  };
}
