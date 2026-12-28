import { i18n } from "../i18n/index.ts";
import { isDeepStrictEqual } from "node:util";
import { SetupError } from "../log.ts";
import { ApplicationCommandType, Routes } from "discord.js";
import type { Config } from "../config.ts";
import { commands } from "../commands/registry.ts";
import { guildIds, object, verifyIdentity, type Api } from "../discord/api.ts";

export type Mode = "list" | "diff" | "deploy" | "clear" | "sync";
export type Remote = { id: string; name: string; type: number; raw: Record<string, unknown> };
type Scope = { guild: string | null; commands: Remote[] };
export type Inventory = Scope[];
type Target = (typeof commands.payload)[number];
export type Action =
  | { kind: "delete"; guild: string | null; command: Remote }
  | { kind: "publish"; guild: null; command: Target };

export async function inventory(api: Api, config: Config): Promise<Inventory> {
  await verifyIdentity(api, config.appId);
  const guilds = await guildIds(api);
  if (config.guildId && !guilds.includes(config.guildId))
    throw new SetupError(i18n.t("testServerUnavailable"));
  const scopes: Inventory = [];
  for (const guild of [null, ...guilds]) {
    const route =
      guild === null
        ? Routes.applicationCommands(config.appId)
        : Routes.applicationGuildCommands(config.appId, guild);
    const response: unknown = await api.get(route, {
      query: new URLSearchParams({ with_localizations: "true" }),
    });
    if (!Array.isArray(response)) throw new SetupError(i18n.t("invalidCommandList"));
    const items = response.map((item: unknown) => {
      const raw = object(item);
      const { id, name, type } = raw;
      if (
        raw.application_id !== config.appId ||
        (raw.guild_id ?? null) !== guild ||
        typeof id !== "string" ||
        !/^\d+$/.test(id) ||
        typeof name !== "string" ||
        typeof type !== "number"
      )
        throw new SetupError(i18n.t("unexpectedCommand"));
      return { id, name, type, raw };
    });
    scopes.push({ guild, commands: items });
  }
  return scopes;
}

function matches(remote: Remote, desired: Target) {
  return (
    remote.raw.description === desired.description &&
    isDeepStrictEqual(remote.raw.name_localizations ?? {}, desired.name_localizations ?? {}) &&
    isDeepStrictEqual(
      remote.raw.description_localizations ?? {},
      desired.description_localizations ?? {},
    ) &&
    isDeepStrictEqual(
      remote.raw.options ?? [],
      JSON.parse(JSON.stringify(desired.options ?? [])) as unknown,
    ) &&
    isDeepStrictEqual(remote.raw.contexts, desired.contexts) &&
    remote.raw.default_member_permissions == null &&
    !remote.raw.nsfw
  );
}

// O destino é um único conjunto global. Uma cópia local sombrearia o comando global.
export function plan(scopes: Inventory, mode: Mode): Action[] {
  if (mode === "list") return [];
  const actions: Action[] = [];
  const required = new Map(commands.payload.map((command) => [command.name, command]));
  for (const scope of scopes) {
    for (const command of scope.commands) {
      const desired =
        scope.guild === null && command.type === ApplicationCommandType.ChatInput
          ? required.get(command.name)
          : undefined;
      if (mode !== "clear" && desired) {
        if (matches(command, desired)) required.delete(command.name);
      } else if (mode !== "deploy" && command.type !== ApplicationCommandType.PrimaryEntryPoint) {
        actions.push({ kind: "delete", guild: scope.guild, command });
      }
    }
  }
  if (mode !== "clear") {
    for (const command of required.values())
      actions.push({ kind: "publish", guild: null, command });
  }
  return actions;
}

export async function apply(api: Api, appId: string, actions: Action[]) {
  for (const action of actions) {
    if (action.kind === "publish") {
      await api.post(Routes.applicationCommands(appId), { body: action.command });
    } else {
      const path =
        action.guild === null
          ? Routes.applicationCommand(appId, action.command.id)
          : Routes.applicationGuildCommand(appId, action.guild, action.command.id);
      await api.delete(path);
    }
  }
}
