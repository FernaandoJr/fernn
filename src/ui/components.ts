import {
  ActionRowBuilder,
  type UserSelectMenuBuilder,
  type RoleSelectMenuBuilder,
  type ChannelSelectMenuBuilder,
  ColorPickerBuilder,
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
  SectionBuilder,
  ThumbnailBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  type APIContainerComponent,
  ComponentType,
} from "discord.js";
import { i18n, type Language } from "../i18n/index.ts";

export const theme = {
  success: { accent: 0x2cd59b, emoji: "fernn_success", fallback: "✅" },
  warning: { accent: 0xffab38, emoji: "fernn_warning", fallback: "⚠️" },
  error: { accent: 0xff5c78, emoji: "fernn_error", fallback: "❌" },
} as const;
export type Tone = "info" | keyof typeof theme;
export type Card = {
  tone: Tone;
  body: string;
  title?: string;
  image?: string;
  imageDescription?: string;
};
export type Icons = ReadonlyMap<string, string>;
export type Choice = { label: string; value: string; description?: string };
export type Field =
  | { kind: "color"; key: string; label: string; description: string; value: number | null }
  | {
      kind?: "text";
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
  upload?: { key: string; label: string; description: string; required?: boolean };
};
export type Row =
  | ActionRowBuilder<UserSelectMenuBuilder>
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
    info: i18n.t("plainStyle", { lng }),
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
  const container = new ContainerBuilder();
  const body =
    content.image && content.imageDescription && content.body === ""
      ? ""
      : text(content.body, 4000);
  let title = content.title;
  let prefix = "";
  if (content.tone !== "info") {
    const style = theme[content.tone];
    const iconId = icons.get(style.emoji);
    prefix = (iconId ? `<:${style.emoji}:${iconId}>` : style.fallback) + "  ";
    title ??= titles(lng)[content.tone];
    container.setAccentColor(style.accent);
  }
  const header = title === undefined ? "" : "## " + prefix + text(title, 120);
  check(header.length + body.length + (footer ? footer.length + 3 : 0) <= 4000);
  if (header) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(header));
  if (body) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
  if (content.image)
    container.addMediaGalleryComponents(
      gallery(content.image, content.imageDescription ?? title ?? body.slice(0, 1024)),
    );
  if (footer)
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent("-# " + footer));
  if (rows.length) container.addSeparatorComponents(new SeparatorBuilder());
  for (const row of rows) container.addActionRowComponents(row.toJSON());
  const json = container.toJSON();
  validateLayout(json);
  return {
    flags: MessageFlags.IsComponentsV2 as const,
    components: [json],
    allowedMentions: { parse: [] },
  };
}

function gallery(url: string, description: string) {
  return new MediaGalleryBuilder().addItems(
    new MediaGalleryItemBuilder().setURL(url).setDescription(description),
  );
}

export type GreetingProfile = {
  avatar: string;
  title: string;
  body: string;
  details: string;
  image: string;
};

export function profileCard(
  profile: GreetingProfile,
  file?: Buffer | null,
  panel?: { body: string; footer: string; rows: Row[] },
) {
  const { avatar, title, body, details, image } = profile;
  const [first, ...rest] = body.split("\n");
  const highlight = first?.trim() && first.length <= 90 && !/^\s*(?:#|>|- |\* |`)/.test(first);
  const lines = highlight ? ["## " + first, rest.join("\n")] : [body];
  if (details) lines.push("-# " + details);
  const section = new SectionBuilder()
    .addTextDisplayComponents(
      ...lines
        .filter((line) => line.trim())
        .map((line) => new TextDisplayBuilder().setContent(line)),
    )
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatar));
  const container = new ContainerBuilder().addSectionComponents(section);
  const attached = image.startsWith("attachment://");
  if (image && (!attached || file)) container.addMediaGalleryComponents(gallery(image, title));
  const components = [container.toJSON()];
  if (panel) {
    const controls = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(panel.body),
      new TextDisplayBuilder().setContent("-# " + panel.footer),
    );
    for (const row of panel.rows) controls.addActionRowComponents(row.toJSON());
    components.push(controls.toJSON());
  }
  return {
    flags: MessageFlags.IsComponentsV2 as const,
    components,
    ...(attached && file
      ? { files: [{ attachment: file, name: image.slice("attachment://".length) }] }
      : {}),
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
    if (field.kind === "color") {
      const picker = new ColorPickerBuilder().setCustomId(text(field.key, 100)).setRequired(false);
      if (field.value !== null) picker.setDefaultColor(field.value);
      builder.addLabelComponents(
        new LabelBuilder()
          .setLabel(text(field.label, 45))
          .setDescription(text(field.description, 100))
          .setColorPickerComponent(picker),
      );
      continue;
    }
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
      .setMinValues(form.upload.required ? 1 : 0)
      .setMaxValues(1)
      .setRequired(form.upload.required ?? false)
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
