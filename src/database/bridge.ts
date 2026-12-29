import { trackActivity } from "./activity.ts";
import { Client as PgClient, type PoolConfig } from "pg";
import { type Client } from "discord.js";
import type { connect } from "./client.ts";
import type { Services } from "./session.ts";
import { failure, type Log } from "../log.ts";
import { mediaBridge } from "../media/bridge.ts";
import { dashboard } from "./dashboard.ts";
type Job = { id: string; actor: string; guild: string; action: unknown };
export function listenDashboard(
  client: Client,
  db: ReturnType<typeof connect>["db"],
  options: PoolConfig,
  services: Services,
  log: Log,
) {
  if (options.database !== "fernn_dev" || process.env.FERNN_WEB !== "true") return async () => {};
  const media = mediaBridge(client, services);
  const stopActivity = trackActivity(client, db, log);
  let socket: PgClient | undefined,
    stopped = false,
    pending = false,
    running: Promise<void> | undefined,
    lastBeat = 0;
  async function tick() {
    if (!client.isReady()) return;
    if (!socket) {
      const pg = new PgClient(options);
      pg.on("error", () => {
        if (socket === pg) socket = undefined;
      });
      pg.on("end", () => {
        if (socket === pg) socket = undefined;
      });
      pg.on("notification", wake);
      try {
        await pg.connect();
        await pg.query("LISTEN fernn_dashboard");
        socket = pg;
        lastBeat = 0;
      } catch (error) {
        await pg.end().catch(() => {});
        throw error;
      }
    }
    const pg = socket;
    if (Date.now() - lastBeat > 20000) {
      await pg.query(
        "INSERT INTO bridge.heartbeat(guilds) VALUES ($1) ON CONFLICT (singleton) DO UPDATE SET guilds=EXCLUDED.guilds, seen=now()",
        [Array.from(client.guilds.cache.keys())],
      );
      await pg.query("DELETE FROM bridge.requests WHERE created<now()-interval '1 minute'");
      lastBeat = Date.now();
    }
    do {
      pending = false;
      const { rows } = await pg.query<Job>(
        "UPDATE bridge.requests SET claimed=true WHERE id=(SELECT id FROM bridge.requests WHERE NOT claimed AND created>now()-interval '10 seconds' ORDER BY created LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,actor,guild,action",
      );
      const job = rows[0];
      if (!job) break;
      const request =
        job.action &&
        typeof job.action === "object" &&
        "kind" in job.action &&
        job.action.kind === "media"
          ? media.handle(job.actor, job.guild, job.action)
          : dashboard(client, db, services, job.actor, job.guild, job.action);
      const reply = await request.catch((error: unknown) => {
        log("dashboard.request_error", failure(error));
        return { ok: false, error: "unavailable" };
      });
      await pg.query("UPDATE bridge.requests SET response=$1 WHERE id=$2", [reply, job.id]);
    } while (!stopped);
  }
  function wake() {
    if (stopped) return;
    if (running) {
      pending = true;
      return;
    }
    pending = false;
    running = tick()
      .catch((error: unknown) => {
        log("dashboard.connection_error", failure(error));
      })
      .finally(() => {
        running = undefined;
        if (pending) wake();
      });
  }
  const timer = setInterval(wake, 10000).unref();
  wake();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await running;
    await media.drain();
    await socket?.end();
    await stopActivity();
  };
}
