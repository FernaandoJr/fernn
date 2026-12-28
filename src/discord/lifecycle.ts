import type { Client } from "discord.js";
import type { Config } from "../config.ts";
import { failure, type Log } from "../log.ts";

export function lifecycle(client: Pick<Client, "login" | "destroy">, log: Log) {
  let closing: Promise<void> | undefined;
  function stop() {
    closing ??= client
      .destroy()
      .then(() => log("client.stopped"))
      .catch((error: unknown) => {
        log("client.stop_failed", failure(error));
        throw error;
      });
    return closing;
  }
  async function start(config: Config, identify: () => Promise<void>) {
    await identify();
    if (closing) return;
    try {
      await client.login(config.token);
    } catch (error) {
      await stop();
      throw error;
    }
  }
  return { start, stop };
}
