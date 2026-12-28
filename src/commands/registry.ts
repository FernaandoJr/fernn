import { i18n } from "../i18n/index.ts";
import { checkLocalizedNames } from "../i18n/discord.ts";
import { type SlashCommandBuilder } from "discord.js";
import { ping, runPing } from "./ping.ts";

export function registry(
  definitions: readonly { data: SlashCommandBuilder; execute: typeof runPing }[],
) {
  const handlers = new Map<string, typeof runPing>();
  const payload = definitions.map(({ data, execute }) => {
    const command = data.toJSON();
    if (handlers.has(command.name)) throw new Error(i18n.t("duplicateCommand"));
    handlers.set(command.name, execute);
    return command;
  });
  checkLocalizedNames(payload);
  return { handlers, payload };
}

export const commands = registry([{ data: ping, execute: runPing }]);
