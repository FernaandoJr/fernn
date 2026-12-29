import { moderationCommands } from "./moderation.ts";
import {
  ApplicationCommandOptionType as Option,
  ApplicationCommandType as Type,
  type ApplicationCommandOptionChoiceData,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type ContextMenuCommandBuilder,
  type MessageContextMenuCommandInteraction,
  type SlashCommandBuilder,
  type UserContextMenuCommandInteraction,
} from "discord.js";
import { i18n } from "../i18n/index.ts";
import { checkLocalizedNames } from "../i18n/discord.ts";
import { validateCooldown, type Action } from "../interactions/routes.ts";
import type { Services } from "../database/session.ts";
import { log, type Log } from "../log.ts";
import { panels } from "../ui/panels.ts";
import type { Icons } from "../ui/components.ts";
import { previewCommand } from "./preview.ts";
import { utilities } from "./utilities.ts";
import { ping, runPing } from "./ping.ts";

type Suggestions = readonly ApplicationCommandOptionChoiceData[];
type Complete = (input: AutocompleteInteraction) => Suggestions | Promise<Suggestions>;
type SlashAction = Action<ChatInputCommandInteraction> & {
  autocomplete?: Readonly<Record<string, Complete>>;
  validateAutocomplete?: (input: AutocompleteInteraction) => boolean | Promise<boolean>;
};
type SlashData = Pick<SlashCommandBuilder, "toJSON">;
export type CommandDefinition =
  | ({ kind?: "slash"; data: SlashData } & (
      SlashAction | { subcommands: Readonly<Record<string, SlashAction>> }
    ))
  | ({ kind: "user"; data: ContextMenuCommandBuilder } & Action<UserContextMenuCommandInteraction>)
  | ({
      kind: "message";
      data: ContextMenuCommandBuilder;
    } & Action<MessageContextMenuCommandInteraction>);

export type CommandPayload =
  ReturnType<SlashData["toJSON"]> | ReturnType<ContextMenuCommandBuilder["toJSON"]>;
type Options = NonNullable<ReturnType<SlashData["toJSON"]>["options"]>;

function leafOptions(options: Options, invalid: () => Error) {
  const names = new Set<string>();
  const paths = new Map<string, Options>();
  for (const item of options) {
    if (names.has(item.name)) throw invalid();
    names.add(item.name);
    if (item.type === Option.Subcommand) paths.set(item.name, item.options ?? []);
    if (item.type === Option.SubcommandGroup) {
      if (!item.options?.length) throw invalid();
      for (const child of item.options) {
        const path = `${item.name} ${child.name}`;
        if (paths.has(path)) throw invalid();
        paths.set(path, child.options ?? []);
      }
    }
  }
  if (
    paths.size > 0 &&
    options.some((item) => item.type !== Option.Subcommand && item.type !== Option.SubcommandGroup)
  )
    throw invalid();
  if (!paths.size) paths.set("", options);
  return paths;
}

export function commandKey(type: number, name: string) {
  return `${type}:${name}`;
}

export function registry(definitions: readonly CommandDefinition[]) {
  const handlers = new Map<string, SlashAction>();
  const users = new Map<string, Action<UserContextMenuCommandInteraction>>();
  const messages = new Map<string, Action<MessageContextMenuCommandInteraction>>();
  const seen = new Set<string>();
  const payload: CommandPayload[] = [];
  for (const definition of definitions) {
    const command = definition.data.toJSON();
    const type = command.type ?? Type.ChatInput;
    const key = commandKey(type, command.name);
    if (seen.has(key)) throw new Error(i18n.t("duplicateCommand"));
    seen.add(key);
    payload.push(command);
    const invalid = () => new Error(i18n.t("invalidCommandRoute", { name: command.name }));
    if (definition.kind === "user" || definition.kind === "message") {
      validateCooldown(definition.cooldownMs);
      if (definition.kind === "user" && type === Type.User) users.set(command.name, definition);
      else if (definition.kind === "message" && type === Type.Message)
        messages.set(command.name, definition);
      else throw invalid();
      continue;
    }
    if (type !== Type.ChatInput) throw invalid();
    const leaves = leafOptions("options" in command ? (command.options ?? []) : [], invalid);
    const routes = new Map(
      Object.entries("subcommands" in definition ? definition.subcommands : { "": definition }),
    );
    if (routes.size !== leaves.size) throw invalid();
    for (const [path, options] of leaves) {
      const route = routes.get(path);
      if (!route) throw invalid();
      validateCooldown(route.cooldownMs);
      const focused = options.filter((option) => "autocomplete" in option && option.autocomplete);
      const completions = route.autocomplete ?? {};
      if (
        focused.length !== Object.keys(completions).length ||
        focused.some((option) => !Object.hasOwn(completions, option.name))
      )
        throw invalid();
      handlers.set(path ? `${command.name} ${path}` : command.name, route);
    }
  }
  checkLocalizedNames(payload);
  return { handlers, users, messages, payload };
}

export function createRegistry(
  logger: Log,
  icons: Icons,
  services: Services,
  previewGuild?: string,
) {
  const ui = panels(logger, icons);
  const registered = registry([
    {
      data: ping,
      access: { guildOnly: true },
      cooldownMs: 2000,
      execute: (interaction) => runPing(interaction, interaction.client.ws.ping),
    },
    ...utilities(ui.open, icons, services, logger),
    ...moderationCommands(ui.open, icons, services, logger),
    ...(previewGuild ? [previewCommand(previewGuild, ui.open)] : []),
  ]);
  return { registered, routes: ui.routes };
}
const globalRegistry = createRegistry(log, new Map(), {});
export const commands = globalRegistry.registered;
export const defaultRoutes = globalRegistry.routes;
