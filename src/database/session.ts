import { Events, type Client } from "discord.js";
import { eventManager } from "../discord/events.ts";
import { loadPreferences } from "../i18n/index.ts";
import { failure, type Log } from "../log.ts";
import { connect, fileOptions } from "./client.ts";
import { repository, type Repository } from "./repository.ts";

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
        const snapshot = await store.preferences();
        if (!closed) loadPreferences(snapshot);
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

export function attachDatabase(client: Client, path: string | undefined, log: Log) {
  if (!path) return;
  const connection = connect(fileOptions(path, "app"), log);
  const detach = synchronizeClient(client, repository(connection.db), log);
  return async () => {
    await detach();
    await connection.close();
  };
}
