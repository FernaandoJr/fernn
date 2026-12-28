import {
  ActionRowBuilder,
  type RoleSelectMenuBuilder,
  type ChannelSelectMenuBuilder,
  FileUploadBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  LabelBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  ModalBuilder,
  SeparatorBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  type APIContainerComponent,
  ComponentType,
} from "discord.js";
import { i18n, type Language } from "../i18n/index.ts";

export const theme = {
  info: { accent: 0x51a9ff, emoji: "fernn_info", fallback: "ℹ️" },
  success: { accent: 0x2cd59b, emoji: "fernn_success", fallback: "✅" },
  warning: { accent: 0xffab38, emoji: "fernn_warning", fallback: "⚠️" },
  error: { accent: 0xff5c78, emoji: "fernn_error", fallback: "❌" },
} as const;
export type Tone = keyof typeof theme;
export type Card = { tone: Tone; body: string; title?: string; image?: string; file?: Buffer };
export type Icons = ReadonlyMap<string, string>;
export type Choice = { label: string; value: string; description?: string };
export type Field = {
  key: string;
  label: string;
  max: number;
  paragraph?: boolean;
  optional?: boolean;
  value?: string;
  placeholder?: string;
};
export type Form = {
  title: string;
  button: string;
  fields: readonly Field[];
  upload?: { key: string; label: string; description: string };
};
export type Row =
  | ActionRowBuilder<RoleSelectMenuBuilder>
  | ActionRowBuilder<ChannelSelectMenuBuilder>
  | ActionRowBuilder<ButtonBuilder>
  | ActionRowBuilder<StringSelectMenuBuilder>;

function check(valid: boolean) {
  if (!valid) throw new RangeError(i18n.t("invalidInterface"));
}
function text(value: string, max: number) {
  check(value.trim().length > 0 && value.length <= max);
  return value;
}

export function titles(lng: Language) {
  return {
    info: i18n.t("information", { lng }),
    success: i18n.t("success", { lng }),
    warning: i18n.t("warning", { lng }),
    error: i18n.t("error", { lng }),
  };
}

export function card(
  lng: Language,
  content: Card,
  icons: Icons,
  rows: Row[] = [],
  footer?: string,
) {
  const style = theme[content.tone];
  const iconId = icons.get(style.emoji);
  const icon = iconId ? `<:${style.emoji}:${iconId}>` : style.fallback;
  const title = text(content.title ?? titles(lng)[content.tone], 120);
  const header = `## ${icon}  ${title}`;
  const body = text(content.body, 4000);
  check(header.length + body.length + (footer?.length ?? 0) + 3 <= 4000);
  const container = new ContainerBuilder()
    .setAccentColor(style.accent)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(header))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
  if (content.image)
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(content.image).setDescription(title),
      ),
    );
  if (footer)
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent("-# " + footer));
  if (rows.length) container.addSeparatorComponents(new SeparatorBuilder());
  for (const row of rows) container.addActionRowComponents(row.toJSON());
  const json = container.toJSON();
  validateLayout(json);
  return {
    flags: MessageFlags.IsComponentsV2 as const,
    ...(content.file && content.image?.startsWith("attachment://")
      ? { files: [{ attachment: content.file, name: content.image.slice("attachment://".length) }] }
      : {}),
    components: [json],
    allowedMentions: { parse: [] },
  };
}

function validateLayout(container: APIContainerComponent) {
  const ids = new Set<string>();
  let count = 1 + container.components.length;
  for (const item of container.components) {
    if (item.type !== ComponentType.ActionRow) continue;
    count += item.components.length;
    for (const control of item.components) {
      if (!("custom_id" in control)) continue;
      check(!ids.has(control.custom_id));
      ids.add(control.custom_id);
    }
  }
  check(count <= 40);
}

export function button(
  id: string,
  label: string,
  style:
    | ButtonStyle.Primary
    | ButtonStyle.Secondary
    | ButtonStyle.Success
    | ButtonStyle.Danger = ButtonStyle.Secondary,
  disabled = false,
) {
  return new ButtonBuilder()
    .setCustomId(text(id, 100))
    .setLabel(text(label, 80))
    .setStyle(style)
    .setDisabled(disabled);
}
export function buttons(...items: ButtonBuilder[]) {
  check(items.length > 0 && items.length <= 5);
  return new ActionRowBuilder<ButtonBuilder>().addComponents(items);
}

export function confirmation(lng: Language, prefix: string) {
  return buttons(
    button(prefix + "confirm", i18n.t("confirm", { lng }), ButtonStyle.Success),
    button(prefix + "cancel", i18n.t("cancel", { lng }), ButtonStyle.Secondary),
  );
}

export function pagination(lng: Language, prefix: string, index: number, total: number) {
  check(
    Number.isInteger(index) && Number.isInteger(total) && total > 1 && index >= 0 && index < total,
  );
  return buttons(
    button(prefix + "prev", i18n.t("previousPage", { lng }), ButtonStyle.Secondary, index === 0),
    button(
      prefix + "next",
      i18n.t("nextPage", { lng }),
      ButtonStyle.Secondary,
      index === total - 1,
    ),
  );
}

export function selection(
  id: string,
  placeholder: string,
  choices: readonly Choice[],
  current?: string,
) {
  check(
    choices.length > 0 &&
      choices.length <= 25 &&
      new Set(choices.map((c) => c.value)).size === choices.length,
  );
  const select = new StringSelectMenuBuilder()
    .setCustomId(text(id, 100))
    .setPlaceholder(text(placeholder, 150))
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(
      choices.map((c) => ({
        label: text(c.label, 100),
        value: text(c.value, 100),
        default: c.value === current,
        ...(c.description ? { description: text(c.description, 100) } : {}),
      })),
    );
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select);
}

export function modal(id: string, form: Form) {
  check(
    form.fields.length > 0 &&
      form.fields.length + (form.upload ? 1 : 0) <= 5 &&
      !form.fields.some((field) => field.key === form.upload?.key) &&
      new Set(form.fields.map((f) => f.key)).size === form.fields.length,
  );
  const builder = new ModalBuilder().setTitle(text(form.title, 45)).setCustomId(text(id, 100));
  for (const field of form.fields) {
    check(Number.isInteger(field.max) && field.max >= 1 && field.max <= 4000);
    const input = new TextInputBuilder()
      .setCustomId(text(field.key, 100))
      .setStyle(field.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(!field.optional)
      .setMinLength(field.optional ? 0 : 1)
      .setMaxLength(field.max);
    if (field.value) input.setValue(field.value);
    if (field.placeholder) input.setPlaceholder(text(field.placeholder, 100));
    builder.addLabelComponents(
      new LabelBuilder().setLabel(text(field.label, 45)).setTextInputComponent(input),
    );
  }
  if (form.upload) {
    const { key, label, description } = form.upload;
    const upload = new FileUploadBuilder()
      .setCustomId(text(key, 100))
      .setMinValues(0)
      .setMaxValues(1)
      .setRequired(false)
      .setFileTypes(".png", ".jpg", ".jpeg", ".gif", ".webp");
    builder.addLabelComponents(
      new LabelBuilder()
        .setLabel(text(label, 45))
        .setDescription(text(description, 100))
        .setFileUploadComponent(upload),
    );
  }
  return builder.toJSON();
}
