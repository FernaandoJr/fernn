import {
  ApplicationCommandType,
  ComponentType,
  InteractionType,
  MessageFlags,
  type Interaction,
  type RepliableInteraction,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { commandKey, commands } from "../commands/registry.ts";
import { i18n, resolveLanguage } from "../i18n/index.ts";
import { failure, type Log } from "../log.ts";
import { accessDenied, moderationTarget } from "./permissions.ts";
import { cooldowns } from "./cooldowns.ts";
import { components as defaultComponents, parseCustomId, type Action } from "./routes.ts";

function slashPath(input: ChatInputCommandInteraction | AutocompleteInteraction) {
  return [
    input.commandName,
    input.options.getSubcommandGroup(false),
    input.options.getSubcommand(false),
  ]
    .filter(Boolean)
    .join(" ");
}

async function notify(input: RepliableInteraction, content: string) {
  if (input.replied) return;
  const message = { content, flags: MessageFlags.Ephemeral } as const;
  if (!input.deferred) await input.reply(message);
  else if (input.ephemeral) await input.editReply({ content });
  else await input.followUp(message);
}

export function dispatcher(
  log: Log,
  registered = commands,
  components = defaultComponents,
  developerIds: readonly string[] = [],
) {
  const developers = new Set(developerIds);
  const active = new Set<string>();
  const limits = cooldowns();

  async function complete(input: AutocompleteInteraction) {
    let suggestions;
    try {
      const route = registered.handlers.get(slashPath(input));
      const name = input.options.getFocused(true).name;
      const options = route?.autocomplete;
      const suggest = options && Object.hasOwn(options, name) ? options[name] : undefined;
      if (
        suggest &&
        route &&
        !accessDenied(input, route.access, route.moderation?.action, developers) &&
        (!route.validateAutocomplete || (await route.validateAutocomplete(input)))
      ) {
        suggestions = (await suggest(input)).slice(0, 25);
      }
    } catch (error) {
      log("autocomplete.failed", { command: input.commandName, ...failure(error) });
    }
    if (!input.responded) await input.respond(suggestions ?? []);
  }

  async function execute<I extends RepliableInteraction, D>(
    input: I,
    route: Action<I, D> | undefined,
    key: string,
    data: D,
  ) {
    const lng = resolveLanguage(input.locale);
    if (!route) return i18n.t("interactionUnavailable", { lng });
    const denied = accessDenied(input, route.access, route.moderation?.action, developers);
    if (denied) return denied;
    if (route.validate && !(await route.validate(input, data)))
      return i18n.t("interactionDenied", { lng });
    const bucket = JSON.stringify([key, input.guildId, input.user.id]);
    const duration = route.cooldownMs ?? 0;
    let run: () => void | Promise<unknown>;
    if (route.moderation) {
      const wait = limits.remaining(bucket);
      if (wait) return i18n.t("cooldownActive", { lng, seconds: Math.ceil(wait / 1000) });
      const { action, targetId, execute } = route.moderation;
      const target = await moderationTarget(input, action, targetId(input, data));
      if (typeof target === "string") return target;
      run = () => execute(input, data, target);
    } else {
      run = () => route.execute(input, data);
    }
    // Outra interação pode ter sido autorizada durante a consulta ao Discord.
    const remaining = limits.take(bucket, duration);
    if (remaining) return i18n.t("cooldownActive", { lng, seconds: Math.ceil(remaining / 1000) });
    await run();
    if (input.type === InteractionType.ApplicationCommand)
      log("command.ok", { command: input.commandName });
    else log("interaction.ok", { route: key });
    return undefined;
  }

  function routeInput(input: RepliableInteraction) {
    if (input.type === InteractionType.ApplicationCommand) {
      const key = commandKey(input.commandType, input.commandName);
      switch (input.commandType) {
        case ApplicationCommandType.ChatInput: {
          const path = slashPath(input);
          return execute(
            input,
            registered.handlers.get(path),
            commandKey(input.commandType, path),
            undefined,
          );
        }
        case ApplicationCommandType.User:
          return execute(input, registered.users.get(input.commandName), key, undefined);
        case ApplicationCommandType.Message:
          return execute(input, registered.messages.get(input.commandName), key, undefined);
        default:
          return undefined;
      }
    }
    const parsed = parseCustomId(input.customId);
    if (!parsed) return i18n.t("interactionUnavailable", { lng: resolveLanguage(input.locale) });
    const { key, data } = parsed;
    if (input.type === InteractionType.ModalSubmit)
      return execute(input, components.modal.get(key), `modal:${key}`, data);
    if (input.componentType === ComponentType.Button)
      return execute(input, components.button.get(key), `button:${key}`, data);
    if (input.componentType === ComponentType.MenuActionItem)
      return execute(input, components.menu.get(key), `menu:${key}`, data);
    return execute(input, components.select.get(key), `select:${key}`, data);
  }

  return async function dispatch(input: Interaction) {
    if (
      active.has(input.id) ||
      (input.type === InteractionType.ApplicationCommandAutocomplete
        ? input.responded
        : input.deferred || input.replied)
    )
      return;
    active.add(input.id);
    try {
      if (input.type === InteractionType.ApplicationCommandAutocomplete) {
        await complete(input);
        return;
      }
      let message;
      try {
        message = await routeInput(input);
      } catch (error) {
        const details = failure(error);
        if (input.type === InteractionType.ApplicationCommand)
          log("command.failed", { command: input.commandName, ...details });
        else log("interaction.failed", details);
        // O Discord pode já ter recebido a resposta ou expirado a interação.
        if (
          "code" in details &&
          typeof details.code === "number" &&
          (details.code === 10062 ||
            details.code === 40060 ||
            (details.code >= 400 && details.code < 600))
        )
          return;
        message = i18n.t("interactionFailed", { lng: resolveLanguage(input.locale) });
      }
      if (message) await notify(input, message);
    } catch (error) {
      log("response.failed", failure(error));
    } finally {
      active.delete(input.id);
    }
  };
}
