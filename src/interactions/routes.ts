import type {
  AnySelectMenuInteraction,
  GuildMember,
  ButtonInteraction,
  MenuActionItemInteraction,
  ModalSubmitInteraction,
} from "discord.js";
import { i18n } from "../i18n/index.ts";
import type { Access, ModerationAction } from "./permissions.ts";

export type Action<I, Data = void> = {
  access?: Access;
  validate?: (interaction: I, data: Data) => boolean | Promise<boolean>;
  cooldownMs?: number;
} & (
  | { moderation?: never; execute: (interaction: I, data: Data) => void | Promise<unknown> }
  | {
      execute?: never;
      moderation: {
        action: ModerationAction;
        targetId: (interaction: I, data: Data) => string | null | undefined;
        execute: (interaction: I, data: Data, target: GuildMember) => void | Promise<unknown>;
      };
    }
);

export function validateCooldown(ms: number | undefined) {
  if (ms !== undefined && (!Number.isSafeInteger(ms) || ms < 0 || ms > 2_147_483_647))
    throw new Error(i18n.t("invalidCooldown"));
}

type ComponentTypes = {
  button: ButtonInteraction;
  select: AnySelectMenuInteraction;
  menu: MenuActionItemInteraction;
  modal: ModalSubmitInteraction;
};
type ComponentDefinitions = {
  [K in keyof ComponentTypes]?: readonly ({ id: string } & Action<ComponentTypes[K], string>)[];
};

const validKey = /^[a-zA-Z][a-zA-Z0-9_.-]{0,99}$/;

type Routes = {
  [K in keyof ComponentTypes]: ReadonlyMap<string, Action<ComponentTypes[K], string>>;
};
function register<I>(
  entries: readonly ({ id: string } & Action<I, string>)[] = [],
  base?: ReadonlyMap<string, Action<I, string>>,
) {
  const map = new Map<string, Action<I, string>>(base);
  for (const entry of entries) {
    if (!validKey.test(entry.id) || map.has(entry.id))
      throw new Error(i18n.t("invalidComponentRoute", { id: entry.id }));
    validateCooldown(entry.cooldownMs);
    map.set(entry.id, entry);
  }
  return map;
}

export function componentRoutes(entries: ComponentDefinitions = {}, base?: Routes) {
  return {
    button: register<ButtonInteraction>(entries.button, base?.button),
    select: register<AnySelectMenuInteraction>(entries.select, base?.select),
    menu: register<MenuActionItemInteraction>(entries.menu, base?.menu),
    modal: register<ModalSubmitInteraction>(entries.modal, base?.modal),
  };
}

// Apenas o primeiro segmento identifica a ação. Os dados restantes são entrada não confiável.
export function parseCustomId(id: string) {
  if (id.length > 100) return null;
  const separator = id.indexOf(":");
  const key = separator < 0 ? id : id.slice(0, separator);
  if (!validKey.test(key)) return null;
  return { key, data: separator < 0 ? "" : id.slice(separator + 1) };
}

export const components = componentRoutes();
