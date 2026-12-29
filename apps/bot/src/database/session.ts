import { mediaStore, type MediaStore } from "../media/store.ts";
import { squareStore } from "../media/blob.ts";
import { listenDashboard } from "./bridge.ts";
import { rankStore } from "./rank.ts";
import { xpStore } from "./xp.ts";
import { startExperience } from "../discord/experience.ts";
import { strikeStore } from "./strikes.ts";
import { recoverEmergencies } from "../discord/emergency.ts";
import { raidStore, type RaidStore } from "./raids.ts";
import { iconStore, type IconStore } from "./icons.ts";
import { startRotations } from "../discord/icon-rotation.ts";
import { purgeNotices, recordNotice } from "./notices.ts";
import { auditStore } from "./audit.ts";
import { roomStore } from "./rooms.ts";
import { automationStore, type AutomationStore } from "./automation.ts";
import { moderationStore, type ModerationStore } from "./moderation.ts";
import { Events, type Client } from "discord.js";
import { eventManager } from "../discord/events.ts";
import { currentPreferences, loadPreferences } from "../i18n/index.ts";
import { failure, type Log } from "../log.ts";
import { connect, fileOptions } from "./client.ts";
import { repository, type Repository } from "@fernn/database/repository";

// A lista do cliente só é autoritativa depois de ClientReady. As consultas são
// serializadas para uma saída não ser sobrescrita por uma leitura anterior.
export function synchronizeClient(
  client: Client,
  store: Pick<Repository, "synchronize" | "preferences">,
  log: Log,
) {
  const events = eventManager(client, log);
  let ready = false,
    closed = false,
    dirty = true;
  let running: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;
  let retry = 1000;

  async function refresh() {
    try {
      do {
        if (dirty) {
          dirty = false;
          const ids = [...client.guilds.cache.keys()];
          await store.synchronize(ids);
          log("database.synced", { guilds: ids.length });
        }
        // Uma confirmação no Discord pode substituir o cache durante esta leitura.
        const before = currentPreferences();
        const snapshot = await store.preferences();
        if (!closed && currentPreferences() === before) loadPreferences(snapshot);
      } while (dirty && !closed);
      retry = 1000;
      schedule(60000);
    } catch (error) {
      dirty = true;
      log("database.unavailable", { retryMs: retry, ...failure(error) });
      schedule(retry);
      retry = Math.min(60000, retry * 2);
    }
  }

  function schedule(ms: number) {
    if (!closed) timer = setTimeout(run, ms).unref();
  }
  function run() {
    if (!ready || closed || running) return;
    clearTimeout(timer);
    running = refresh().finally(() => {
      running = undefined;
    });
  }
  function changed() {
    dirty = true;
    run();
  }
  events.listen(
    Events.ClientReady,
    () => {
      ready = true;
      changed();
    },
    true,
  );
  events.listen(Events.GuildCreate, changed);
  events.listen(Events.GuildDelete, changed);
  events.listen(Events.ShardResume, changed);
  return async () => {
    closed = true;
    events.dispose();
    clearTimeout(timer);
    await running;
  };
}

export type Services = {
  media?: MediaStore;
  messageContent?: boolean;
  cards?: ReturnType<typeof rankStore>;
  xp?: ReturnType<typeof xpStore>;
  strikes?: ReturnType<typeof strikeStore>;
  raids?: RaidStore;
  icons?: IconStore;
  audit?: ReturnType<typeof auditStore>;
  reportNotice?: (
    guild: string,
    code: "raidAlert" | "deliveryFailure",
    event: string,
  ) => Promise<void>;
  rooms?: ReturnType<typeof roomStore>;
  moderation?: ModerationStore;
  automation?: AutomationStore;
  store?: Pick<Repository, "setUserLanguage" | "setGuildLanguage">;
};
export function attachDatabase(
  client: Client,
  path: string | undefined,
  log: Log,
  services: Services = {},
) {
  if (!path) return;
  const options = fileOptions(path, "app");
  const connection = connect(options, log);
  const store = repository(connection.db);
  const audit = auditStore(connection.db);
  services.audit = audit;
  services.reportNotice = async (guild, code, event) =>
    recordNotice(connection.db, guild, code, event).catch((e: unknown) =>
      log("notice.save_failed", failure(e)),
    );
  const strikes = strikeStore(connection.db);
  services.strikes = strikes;
  if (options.database === "fernn_dev" && process.env.SQUARE_BLOB_KEY)
    services.media = mediaStore(connection.db, squareStore(process.env.SQUARE_BLOB_KEY), log);
  const media = services.media;
  services.icons = iconStore(connection.db, media);
  const stopRotations = startRotations(client, services.icons, log);
  let collecting: Promise<void> | undefined;
  const clean = () => {
    if (media && !collecting)
      collecting = media
        .collect()
        .catch((e: unknown) => log("media.cleanup_failed", failure(e)))
        .finally(() => {
          collecting = undefined;
        });
    void strikes.purge().catch((e: unknown) => log("strikes.cleanup_failed", failure(e)));
    void purgeNotices(connection.db).catch((e: unknown) => log("notice.purge_failed", failure(e)));
    void audit.purge().catch((e: unknown) => log("audit.cleanup_failed", failure(e)));
  };
  const timer = setInterval(clean, 3600000).unref();
  client.once(Events.ClientReady, clean);
  services.store = store;
  services.rooms = roomStore(connection.db);
  services.automation = automationStore(connection.db, media);
  services.moderation = moderationStore(connection.db);
  services.raids = raidStore(connection.db);
  services.cards = rankStore(connection.db, media);
  services.xp = xpStore(connection.db);
  const stopDashboard = listenDashboard(client, connection.db, options, services, log);
  const stopExperience = startExperience(client, services, log);
  const stopRecovery = recoverEmergencies(client, services, log);
  const detach = synchronizeClient(client, store, log);
  return async () => {
    clearInterval(timer);
    client.off(Events.ClientReady, clean);
    await stopDashboard();
    await Promise.all([stopRotations(), stopRecovery(), stopExperience()]);
    await collecting;
    delete services.media;
    delete services.cards;
    delete services.xp;
    delete services.strikes;
    delete services.raids;
    delete services.icons;
    delete services.reportNotice;
    delete services.audit;
    delete services.store;
    delete services.rooms;
    delete services.automation;
    delete services.moderation;
    await detach();
    await connection.close();
  };
}
