import { readFile } from "node:fs/promises";
import { Routes } from "discord.js";
import { verifyIdentity, object, type Api } from "../discord/api.ts";
import { i18n } from "../i18n/index.ts";
import { SetupError, type Log } from "../log.ts";
import { theme } from "./components.ts";

export function emojiImage(png: Buffer) {
  if (
    png.length < 24 ||
    png.length > 256 * 1024 ||
    png.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
    png.readUInt32BE(16) !== 128 ||
    png.readUInt32BE(20) !== 128
  )
    throw new SetupError(i18n.t("invalidInterface"));
  return "data:image/png;base64," + png.toString("base64");
}

export async function provisionEmojis(api: Api, appId: string, apply: boolean, log: Log) {
  await verifyIdentity(api, appId);
  const path = Routes.applicationEmojis(appId);
  const read = async () => {
    const { items } = object(await api.get(path));
    if (!Array.isArray(items)) throw new SetupError(i18n.t("invalidDiscordResponse"));
    return new Set(items.map((item: unknown) => object(item).name));
  };
  const current = await read();
  const names = Object.values(theme).map((x) => x.emoji);
  for (const name of names) {
    if (current.has(name)) continue;
    const png = await readFile(new URL("../../assets/emojis/" + name + ".png", import.meta.url));
    const image = emojiImage(png);
    log("emoji.missing", { name, apply });
    if (apply)
      await api.post(path, {
        body: { name, image },
      });
  }
  if (apply) {
    const after = await read();
    if (!names.every((name) => after.has(name)))
      throw new SetupError(i18n.t("invalidDiscordResponse"));
    log("emojis.verified", { count: names.length });
  }
}
