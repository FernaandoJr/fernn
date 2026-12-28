import { randomUUID } from "node:crypto";
import {
  ButtonStyle,
  ComponentType,
  InteractionType,
  MessageFlags,
  type AnySelectMenuInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import { i18n, interactionLanguage, type Language } from "../i18n/index.ts";
import { failure, type Log } from "../log.ts";
import { componentRoutes, components } from "../interactions/routes.ts";
import {
  button,
  buttons,
  card,
  confirmation,
  modal,
  pagination,
  selection,
  type Card,
  type Form,
  type Icons,
  type Row,
} from "./components.ts";

type Input = ButtonInteraction | AnySelectMenuInteraction | ModalSubmitInteraction;
type Page = Card & { label: string };
export type Panel = {
  pages: readonly Page[];
  picker?: string;
  shortcut?: number;
  form?: Form & { preview: (fields: ReadonlyMap<string, string>) => string };
  initial?: number;
  saveError?: string;
  save?: (index: number, input: ButtonInteraction) => Promise<Card>;
  confirm?: (index: number, fields: ReadonlyMap<string, string>) => Card;
};
type State = {
  spec: Panel;
  lng: Language;
  origin: ChatInputCommandInteraction;
  messageId: string;
  expires: number;
  page: number;
  revision: number;
  pending: string | null;
  fields: Map<string, string>;
  busy: boolean;
  timer?: NodeJS.Timeout;
};

export function panels(log: Log, icons: Icons = new Map()) {
  const active = new Map<string, State>();

  function render(id: string, s: State) {
    const { spec, lng, page, fields } = s;
    const current = spec.pages[page]!;
    const prefix = `panel:${id}:${s.revision}:`;
    const rows: Row[] = [];
    if (spec.picker)
      rows.push(
        selection(
          prefix + "pick",
          spec.picker,
          spec.pages.map((p, i) => ({ value: String(i), label: p.label })),
          String(page),
        ),
      );
    if (spec.pages.length > 1) rows.push(pagination(lng, prefix, page, spec.pages.length));
    const actions =
      spec.confirm || spec.save
        ? confirmation(lng, prefix)
        : buttons(button(prefix + "cancel", i18n.t("closePanel", { lng })));
    if (spec.shortcut !== undefined && page !== spec.shortcut) {
      const jump = spec.pages[spec.shortcut];
      if (!jump) throw new RangeError(i18n.t("invalidInterface"));
      actions.setComponents(
        button(prefix + "jump", jump.label, ButtonStyle.Primary),
        ...actions.components,
      );
    }
    if (spec.form)
      actions.setComponents(
        button(prefix + "edit", spec.form.button, ButtonStyle.Primary),
        ...actions.components,
      );
    rows.push(actions);
    const footer = i18n.t("panelFooter", {
      lng,
      page: page + 1,
      total: spec.pages.length,
      expiry: `<t:${Math.floor(s.expires / 1000)}:R>`,
    });
    const body = spec.form && fields.size ? spec.form.preview(fields) : current.body;
    return card(lng, { ...current, body }, icons, rows, footer);
  }

  function remove(id: string, s: State) {
    clearTimeout(s.timer);
    active.delete(id);
  }
  async function expire(id: string, s: State) {
    if (!active.has(id) || s.busy) return;
    remove(id, s);
    try {
      await s.origin.editReply(
        card(s.lng, { tone: "warning", body: i18n.t("panelExpired", { lng: s.lng }) }, icons),
      );
    } catch (error) {
      log("panel.expire_failed", failure(error));
    }
  }

  async function open(origin: ChatInputCommandInteraction, spec: Panel, ttl = 300000) {
    const page = spec.initial ?? 0;
    if (
      !Number.isInteger(page) ||
      !spec.pages[page] ||
      !Number.isInteger(ttl) ||
      ttl < 1000 ||
      ttl > 840000
    )
      throw new RangeError(i18n.t("invalidInterface"));
    const id = randomUUID();
    const s: State = {
      origin,
      lng: interactionLanguage(origin),
      spec,
      messageId: "",
      page,
      revision: 0,
      fields: new Map(),
      expires: Date.now() + ttl,
      pending: null,
      busy: false,
    };
    const message = render(id, s);
    const result = await origin.reply({
      ...message,
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      withResponse: true,
    });
    s.messageId = result.resource?.message?.id ?? (await origin.fetchReply()).id;
    active.set(id, s);
    s.timer = setTimeout(
      () => {
        void expire(id, s);
      },
      Math.max(0, s.expires - Date.now()),
    ).unref();
  }

  async function handle(input: Input, data: string) {
    const [id, revision, action, nonce, ...extra] = data.split(":");
    const lng = interactionLanguage(input);
    const reject = async (body: string) => {
      await input.reply({
        ...card(lng, { tone: "warning", body }, icons),
        flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      });
    };
    const invalid = () => reject(i18n.t("interactionUnavailable", { lng }));
    const s = id ? active.get(id) : undefined;
    if (!id || !s || s.expires <= Date.now()) return reject(i18n.t("panelExpired", { lng }));
    if (
      s.origin.user.id !== input.user.id ||
      s.origin.guildId !== input.guildId ||
      s.origin.channelId !== input.channelId ||
      s.messageId !== input.message?.id
    )
      return reject(i18n.t("panelOwnerOnly", { lng }));
    if (s.busy || String(s.revision) !== revision || extra.length || !action) return invalid();
    const { spec } = s;
    s.busy = true;
    try {
      let page = s.page;
      let fields = s.fields;
      if (input.type === InteractionType.ModalSubmit) {
        if (
          !input.isFromMessage() ||
          action !== "submit" ||
          !spec.form ||
          !nonce ||
          nonce !== s.pending
        )
          return await invalid();
        fields = new Map();
        for (const field of spec.form.fields) {
          const value = input.fields.getTextInputValue(field.key).trim();
          if (!value || value.length > field.max)
            return await reject(i18n.t("invalidPanelInput", { lng }));
          fields.set(field.key, value);
        }
      } else if (nonce !== undefined) return await invalid();
      else if (input.componentType === ComponentType.StringSelect) {
        const value = input.values[0];
        if (
          action !== "pick" ||
          !spec.picker ||
          input.values.length !== 1 ||
          !value ||
          String(Number(value)) !== value
        )
          return await invalid();
        page = Number(value);
      } else if (input.componentType === ComponentType.Button) {
        if (action === "edit" && spec.form) {
          const token = randomUUID();
          const form = modal(`panel:${id}:${s.revision}:submit:${token}`, spec.form);
          await input.showModal(form);
          s.pending = token;
          return;
        }
        if (action === "confirm" || action === "cancel") {
          if (action === "confirm" && spec.save) {
            await input.deferUpdate();
            const result = await spec.save(s.page, input).catch((error: unknown): Card => {
              log("panel.save_failed", failure(error));
              return { tone: "error", body: spec.saveError ?? i18n.t("saveUnavailable", { lng }) };
            });
            remove(id, s);
            await input.editReply(card(interactionLanguage(input), result, icons));
            return;
          }
          if (action === "confirm" && !spec.confirm) return await invalid();
          const result: Card =
            action === "confirm"
              ? spec.confirm!(s.page, s.fields)
              : {
                  tone: "info",
                  body:
                    spec.confirm || spec.save
                      ? i18n.t("panelCancelled", { lng: s.lng })
                      : i18n.t("panelClosed", { lng: s.lng }),
                };
          const message = card(s.lng, result, icons);
          await input.update(message);
          remove(id, s);
          return;
        }
        if (action === "jump" && spec.shortcut !== undefined) page = spec.shortcut;
        else if (action === "prev") page--;
        else if (action === "next") page++;
        else return await invalid();
      } else return await invalid();
      if (!Number.isInteger(page) || page < 0 || page >= spec.pages.length) return await invalid();
      const change = { page, fields, revision: s.revision + 1, pending: null };
      await input.update(render(id, { ...s, ...change }));
      Object.assign(s, change);
    } finally {
      s.busy = false;
      if (s.expires <= Date.now()) await expire(id, s);
    }
  }
  const route = { id: "panel", execute: handle };
  return {
    open,
    routes: componentRoutes({ button: [route], select: [route], modal: [route] }, components),
  };
}
