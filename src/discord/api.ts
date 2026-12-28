import { i18n } from "../i18n/index.ts";
import { SetupError } from "../log.ts";
import { REST, Routes } from "discord.js";

export type Api = Pick<REST, "get" | "post" | "delete">;

export function createApi(token: string): Api {
  return new REST({ version: "10", timeout: 15000, retries: 2 }).setToken(token);
}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new SetupError(i18n.t("invalidDiscordResponse"));
  return value as Record<string, unknown>;
}

export async function verifyIdentity(api: Api, appId: string) {
  const current = object(await api.get(Routes.currentApplication()));
  if (current.id !== appId) throw new SetupError(i18n.t("applicationMismatch"));
}

export async function guildIds(api: Api) {
  const ids = new Set<string>();
  let after = "0";
  for (;;) {
    const page: unknown = await api.get(Routes.userGuilds(), {
      query: new URLSearchParams({ limit: "200", after }),
    });
    if (!Array.isArray(page)) throw new SetupError(i18n.t("invalidServerList"));
    for (const item of page) {
      const { id } = object(item);
      if (typeof id !== "string" || !/^\d+$/.test(id) || ids.has(id))
        throw new SetupError(i18n.t("invalidServerPage"));
      ids.add(id);
      after = id;
    }
    if (page.length < 200) return [...ids];
  }
}
