import { Events, PermissionFlagsBits as P, type Client, type Guild } from "discord.js";
import { type Rotation, type IconState, type IconStore } from "../database/icons.ts";
import { animated, captureIcon } from "./icon-images.ts";
import { failure, log, type Log } from "../log.ts";
import { serverLanguage, i18n } from "../i18n/index.ts";

export function advance(state: IconState) {
  const ids = state.items.map((item) => item.id);
  const pool = state.remaining.length ? state.remaining : ids;
  const candidates = pool.length > 1 ? pool.filter((id) => id !== state.current) : pool;
  const current = state.random
    ? candidates[Math.floor(Math.random() * candidates.length)]
    : ids[(ids.indexOf(state.current ?? "") + 1) % ids.length];
  if (!current) throw new RangeError("Empty icon library");
  return {
    ...state,
    current,
    remaining: state.random ? pool.filter((id) => id !== current) : [],
    failed: false,
  };
}
export function schedule(state: IconState) {
  return new Date(Date.now() + state.hours * 3600000);
}
type Mode = "start" | "next" | "restore" | "auto";
export async function rotate(
  store: IconStore,
  guild: Guild,
  rotation: Rotation,
  mode: Mode,
  actor?: string,
  planned?: IconState,
) {
  const { state, guildId } = rotation;
  if (guild.id !== guildId || (mode === "restore" ? !state.original : !state.items.length))
    return "conflict";
  const restoring = mode === "restore";
  const next = restoring
    ? { ...state, original: null, current: null, remaining: [], failed: false }
    : (planned ?? advance(state));
  const item = state.items.find((i) => i.id === next.current);
  const format = restoring ? state.original : item?.format;
  const enabled = !restoring && (mode === "start" || !!rotation.dueAt);
  let claimed: Rotation | undefined;
  try {
    if (!guild.members.me?.permissions.has(P.ManageGuild)) throw Error();
    if (!format || (format === "gif" && !animated(guild))) throw Error();
    const bytes =
      format === "none" ? null : await store.file(guildId, restoring ? "original" : item!.id);
    if (bytes === undefined) throw Error();
    const originalHash = guild.icon;
    const captured = state.original ? null : await captureIcon(guild);
    if (!state.original && !captured) throw Error();
    if (!state.original && originalHash !== guild.icon) return "conflict";
    const original = captured?.format ?? state.original;
    claimed = await store.write(
      rotation,
      { ...state, original },
      restoring ? null : rotation.dueAt,
      captured?.bytes ? { id: "original", bytes: captured.bytes } : undefined,
      "claim",
    );
    if (!claimed) return "conflict";
    const lng = serverLanguage(guildId);
    const reason =
      (restoring ? i18n.t("restoreIcon", { lng }) : i18n.t("iconRotation", { lng })) +
      (actor ? " · " + actor : "");
    await guild.setIcon(
      bytes ? "data:image/" + format + ";base64," + bytes.toString("base64") : null,
      reason,
    );
    const saved = await store.write(
      claimed,
      { ...next, original: restoring ? null : original },
      enabled ? schedule(next) : null,
      restoring ? { id: "original", bytes: null } : undefined,
      "finish",
    );
    return saved ? "ok" : "conflict";
  } catch (error) {
    log("icons.change_failed", failure(error));
    const current = claimed ?? rotation;
    await store.write(
      current,
      { ...current.state, failed: true },
      null,
      undefined,
      claimed ? "finish" : "save",
    );
    return "failed";
  }
}

export function startRotations(client: Client, store: IconStore, logger: Log) {
  let running: Promise<void> | undefined;
  let closed = false;
  async function scan() {
    for (const row of await store.due()) {
      if (closed) return;
      const guild = client.guilds.cache.get(row.guildId);
      if (!guild?.available) continue;
      await rotate(store, guild, row, "auto").catch((e: unknown) =>
        logger("icons.rotation_failed", failure(e)),
      );
    }
  }
  function run() {
    if (closed || running || !client.isReady()) return;
    running = scan()
      .catch((e: unknown) => logger("icons.scan_failed", failure(e)))
      .finally(() => {
        running = undefined;
      });
  }
  client.once(Events.ClientReady, run);
  const timer = setInterval(run, 60000).unref();
  return async () => {
    closed = true;
    clearInterval(timer);
    client.off(Events.ClientReady, run);
    await running;
  };
}
