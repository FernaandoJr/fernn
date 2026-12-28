import type { Client, ClientEvents } from "discord.js";
import { failure, type Log } from "../log.ts";

export function eventManager(client: Client, log: Log) {
  const removers = new Set<() => void>();
  function listen<K extends keyof ClientEvents>(
    name: K,
    handler: (...args: ClientEvents[K]) => void | Promise<void>,
    once = false,
  ) {
    const listener = (...args: ClientEvents[K]) => {
      if (once) removers.delete(remove);
      try {
        const result = handler(...args);
        if (result)
          void result.catch((error: unknown) =>
            log("event.failed", { event: name, ...failure(error) }),
          );
      } catch (error) {
        log("event.failed", { event: name, ...failure(error) });
      }
    };
    if (once) client.once(name, listener);
    else client.on(name, listener);
    const remove = () => {
      client.off(name, listener);
      removers.delete(remove);
    };
    removers.add(remove);
    return remove;
  }
  return {
    listen,
    dispose() {
      for (const remove of removers) remove();
    },
  };
}
