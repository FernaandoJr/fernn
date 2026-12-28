import { preview } from "../commands/preview.ts";
import { i18n } from "../i18n/index.ts";
import { isDeepStrictEqual } from "node:util";
import { SetupError } from "../log.ts";
import { ApplicationCommandType, Routes } from "discord.js";
import type { Config } from "../config.ts";
import { commandKey, commands } from "../commands/registry.ts";
import { guildIds, object, verifyIdentity, type Api } from "../discord/api.ts";

export type Mode = "list" | "diff" | "deploy" | "clear" | "sync";
export type Remote = { id: string; name: string; type: number; raw: Record<string, unknown> };
type Scope = { guild: string | null; commands: Remote[] };
export type Inventory = Scope[];
type Target = (typeof commands.payload)[number];
export type Action =
  | { kind: "delete"; guild: string | null; command: Remote }
  | { kind: "publish"; guild: string | null; command: Target };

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

// A API pode devolver valores padrão que o builder omite em opções aninhadas.
function normalizeOptions(options: unknown): unknown {
  return JSON.parse(
    JSON.stringify(options ?? [], (key, value: unknown) => {
      if (value === null && (key === "name_localizations" || key === "description_localizations"))
        return undefined;
      if (value === false && (key === "required" || key === "autocomplete")) return undefined;
      if (Array.isArray(value) && value.length === 0 && (key === "options" || key === "choices"))
        return undefined;
      return value;
    }),
  ) as unknown;
}

function matches(remote: Remote, desired: Target) {
  return (
    (remote.raw.description ?? "") === ("description" in desired ? desired.description : "") &&
    isDeepStrictEqual(remote.raw.name_localizations ?? {}, desired.name_localizations ?? {}) &&
    isDeepStrictEqual(
      remote.raw.description_localizations ?? {},
      "description_localizations" in desired ? (desired.description_localizations ?? {}) : {},
    ) &&
    isDeepStrictEqual(
      normalizeOptions(remote.raw.options),
      normalizeOptions("options" in desired ? desired.options : []),
    ) &&
    (!desired.contexts || isDeepStrictEqual(remote.raw.contexts, desired.contexts)) &&
    (remote.raw.default_member_permissions ?? null) ===
      (desired.default_member_permissions ?? null) &&
    (remote.raw.nsfw ?? false) === (desired.nsfw ?? false)
  );
}

// A prévia só pode ser publicada no servidor configurado.
export function plan(
  scopes: Inventory,
  mode: Mode,
  targets: readonly Target[] = commands.payload,
  previewGuild?: string,
): Action[] {
  if (mode === "list") return [];
  const actions: Action[] = [];
  const required = new Map(
    targets.map((command) => [
      commandKey(command.type ?? ApplicationCommandType.ChatInput, command.name),
      command,
    ]),
  );
  let pending = previewGuild ? preview.toJSON() : undefined;
  for (const scope of scopes) {
    for (const command of scope.commands) {
      const key = commandKey(command.type, command.name);
      if (
        mode !== "clear" &&
        scope.guild === previewGuild &&
        pending &&
        command.type === ApplicationCommandType.ChatInput &&
        command.name === pending.name
      ) {
        if (matches(command, pending)) pending = undefined;
        continue;
      }
      const desired = scope.guild === null ? required.get(key) : undefined;
      if (mode !== "clear" && desired) {
        if (matches(command, desired)) required.delete(key);
      } else if (mode !== "deploy" && command.type !== ApplicationCommandType.PrimaryEntryPoint) {
        actions.push({ kind: "delete", guild: scope.guild, command });
      }
    }
  }
  if (mode !== "clear") {
    if (pending && previewGuild)
      actions.push({ kind: "publish", guild: previewGuild, command: pending });
    for (const command of required.values())
      actions.push({ kind: "publish", guild: null, command });
  }
  return actions;
}

export async function apply(api: Api, appId: string, actions: Action[]) {
  for (const action of actions) {
    if (action.kind === "publish") {
      await api.post(
        action.guild === null
          ? Routes.applicationCommands(appId)
          : Routes.applicationGuildCommands(appId, action.guild),
        { body: action.command },
      );
    } else {
      const path =
        action.guild === null
          ? Routes.applicationCommand(appId, action.command.id)
          : Routes.applicationGuildCommand(appId, action.guild, action.command.id);
      await api.delete(path);
    }
  }
}
