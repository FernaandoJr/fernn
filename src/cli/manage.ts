import { ApplicationCommandType } from "discord.js";
import { i18n } from "../i18n/index.ts";
import { SetupError } from "../log.ts";
import type { Config } from "../config.ts";
import type { Api } from "../discord/api.ts";
import type { Log } from "../log.ts";
import { apply, inventory, plan, type Inventory, type Mode } from "./plan.ts";

function modeFrom(value: string | undefined): Mode {
  if (
    value === "list" ||
    value === "diff" ||
    value === "clear" ||
    value === "sync" ||
    value === "deploy"
  )
    return value;
  throw new SetupError(i18n.t("unknownOperation"));
}

export async function manage(
  api: Api,
  config: Config,
  args: string[],
  log: Log,
  backup: (scopes: Inventory) => Promise<void>,
) {
  const mode = modeFrom(args[0]);
  const confirmed = args.length === 3 && args[1] === "--apply" && args[2] === config.appId;
  if (args.length !== 1 && (!confirmed || mode === "list" || mode === "diff"))
    throw new SetupError(i18n.t("invalidConfirmation"));
  const scopes = await inventory(api, config);
  const previewGuild = config.preview ? config.guildId : undefined;
  const actions = plan(scopes, mode, undefined, previewGuild);
  log("commands.inventory", {
    application: config.appId,
    guilds: scopes.length - 1,
    changes: actions.length,
  });
  if (mode === "list") {
    for (const scope of scopes) {
      for (const command of scope.commands)
        log("commands.registered", {
          scope: scope.guild ?? "global",
          id: command.id,
          name: command.name,
          type: command.type,
        });
    }
    return;
  }
  for (const action of actions)
    log("commands.plan", {
      action: action.kind,
      scope: action.guild ?? "global",
      name: action.command.name,
      type: action.command.type ?? ApplicationCommandType.ChatInput,
    });
  if (!confirmed || !actions.length) return;
  await backup(scopes);
  await apply(api, config.appId, actions);
  const remaining = plan(await inventory(api, config), mode, undefined, previewGuild);
  if (remaining.length) throw new SetupError(i18n.t("commandVerificationFailed"));
  log("commands.verified", { changes: actions.length });
}
