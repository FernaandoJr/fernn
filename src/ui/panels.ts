import { randomUUID } from "node:crypto";
import {
  ButtonStyle,
  ComponentType,
  InteractionType,
  MessageFlags,
  type AnySelectMenuInteraction,
  type Attachment,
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
  profileCard,
  type GreetingProfile,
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
type Page = Card & {
  label: string;
  profile?: GreetingProfile;
  file?: Buffer;
  loadFile?: () => Promise<Buffer | null | undefined>;
};
export type Panel = {
  pages: readonly Page[];
  picker?: string;
  keepOnExpiry?: boolean;
  pagination?: { page: number; total: number };
  rows?: (prefix: string) => Row[];
  navigate?: (
    action: string,
    values: readonly string[],
    fields: ReadonlyMap<string, string>,
    upload?: Attachment,
  ) => Panel | string | undefined | Promise<Panel | string | undefined>;
  permission?: bigint;
  confirmLabel?: (index: number) => string;
  shortcut?: number;
  form?: Form & { preview?: (fields: ReadonlyMap<string, string>) => string };
  initial?: number;
  saveError?: string;
  afterSave?: () => Promise<Panel>;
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
    const rows: Row[] = spec.rows?.(prefix) ?? [];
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
    if (spec.confirmLabel) actions.components[0]!.setLabel(spec.confirmLabel(page));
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
    if (!spec.keepOnExpiry) rows.push(actions);
    const total = spec.pagination?.total ?? spec.pages.length;
    const expiry = `<t:${Math.floor(s.expires / 1000)}:R>`;
    const footer =
      total === 1
        ? i18n.t("panelExpiry", { lng, expiry })
        : i18n.t("panelFooter", { lng, page: spec.pagination?.page ?? page + 1, total, expiry });
    const body = spec.form?.preview && fields.size ? spec.form.preview(fields) : current.body;
    if (current.profile) return profileCard(current.profile, current.file, { body, rows, footer });
    return renderPage(lng, { ...current, body }, rows, rows.length ? footer : undefined);
  }

  function renderPage(lng: Language, current: Page, rows: Row[] = [], footer?: string) {
    const result = card(lng, current, icons, rows, footer);
    if (current.file && current.image?.startsWith("attachment://"))
      return {
        ...result,
        files: [{ attachment: current.file, name: current.image.slice("attachment://".length) }],
      };
    return result;
  }

  function remove(id: string, s: State) {
    clearTimeout(s.timer);
    active.delete(id);
  }
  async function expire(id: string, s: State) {
    if (!active.has(id) || s.busy) return;
    remove(id, s);
    try {
      await s.origin.editReply({
        ...(s.spec.keepOnExpiry
          ? renderPage(s.lng, s.spec.pages[s.page]!)
          : card(s.lng, { tone: "warning", body: i18n.t("panelExpired", { lng: s.lng }) }, icons)),
        attachments: [],
      });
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
    if (origin.deferred) s.messageId = (await origin.editReply(message)).id;
    else {
      const result = await origin.reply({
        ...message,
        flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        withResponse: true,
      });
      s.messageId = result.resource?.message?.id ?? (await origin.fetchReply()).id;
    }
    if (spec.keepOnExpiry && spec.pagination?.total === 1) return;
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
    if (spec.permission && !input.memberPermissions?.has(spec.permission))
      return reject(i18n.t("missingMemberPermissions", { lng }));
    s.busy = true;
    try {
      const navigate = async (
        values: readonly string[],
        fields: ReadonlyMap<string, string>,
        upload?: Attachment,
        saved?: Panel,
      ) => {
        const pending = saved ?? spec.navigate?.(action, values, fields, upload);
        const deferred = !!saved || pending instanceof Promise;
        if (!saved && deferred) await input.deferUpdate();
        const next = await pending;
        if (deferred && (!next || typeof next === "string")) {
          await input.followUp({
            content: next ?? i18n.t("interactionUnavailable", { lng }),
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        if (typeof next === "string") return reject(next);
        if (!next || (input.type === InteractionType.ModalSubmit && !input.isFromMessage()))
          return invalid();
        const change = {
          spec: next,
          page: next.initial ?? 0,
          revision: s.revision + 1,
          fields: new Map<string, string>(),
          pending: null,
        };
        const current = next.pages[change.page]!;
        if (current.loadFile) {
          if (!deferred) await input.deferUpdate();
          const file = await current.loadFile();
          if (!file) {
            await input.followUp({
              content: i18n.t("settingsConflict", { lng }),
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          const pages = next.pages.map((page) => (page === current ? { ...page, file } : page));
          await input.editReply({
            ...render(id, { ...s, ...change, spec: { ...next, pages } }),
            attachments: [],
          });
        } else if (deferred)
          await input.editReply({ ...render(id, { ...s, ...change }), attachments: [] });
        else await input.update({ ...render(id, { ...s, ...change }), attachments: [] });
        Object.assign(s, change);
      };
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
          if (field.kind === "color") {
            const color = input.fields.getPickedColor(field.key);
            if (color === null) continue;
            if (!Number.isInteger(color) || color < 0 || color > 0xffffff)
              return await reject(i18n.t("invalidPanelInput", { lng }));
            fields.set(field.key, "#" + color.toString(16).padStart(6, "0").toUpperCase());
            continue;
          }
          const value = input.fields.getTextInputValue(field.key).trim();
          if ((!value && !field.optional) || value.length > field.max)
            return await reject(i18n.t("invalidPanelInput", { lng }));
          fields.set(field.key, value);
        }
        if (spec.navigate) {
          const uploaded = spec.form.upload
            ? input.fields.getUploadedFiles(spec.form.upload.key)
            : null;
          if (uploaded && uploaded.size > 1) return await invalid();
          return await navigate([], fields, uploaded?.first());
        }
      } else if (nonce !== undefined) return await invalid();
      else if (spec.navigate && action.startsWith("nav-"))
        return await navigate(
          input.componentType === ComponentType.Button ? [] : input.values,
          fields,
        );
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
          if (spec.keepOnExpiry) return await invalid();
          if (action === "confirm" && spec.save) {
            await input.deferUpdate();
            const result = await spec.save(s.page, input).catch((error: unknown): Card => {
              log("panel.save_failed", failure(error));
              return { tone: "error", body: spec.saveError ?? i18n.t("saveUnavailable", { lng }) };
            });
            if (result.tone === "success" && spec.afterSave) {
              const next = await spec.afterSave().catch((e: unknown) => {
                log("panel.refresh_failed", failure(e));
              });
              if (next) return await navigate([], new Map(), undefined, next);
            }
            remove(id, s);
            await input.editReply({
              ...card(interactionLanguage(input), result, icons),
              attachments: [],
            });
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
          await input.update({ ...message, attachments: [] });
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
