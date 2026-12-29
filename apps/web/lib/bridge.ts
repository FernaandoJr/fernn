import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { Action, Reply, MediaEnvelope, MediaReply } from "@fernn/contract";
export function dispatch(pool: Pool, actor: string, guild: string, action: Action): Promise<Reply>;
export function dispatch(
  pool: Pool,
  actor: string,
  guild: string,
  action: MediaEnvelope,
): Promise<MediaReply>;
export async function dispatch(
  pool: Pool,
  actor: string,
  guild: string,
  action: Action | MediaEnvelope,
): Promise<Reply | MediaReply> {
  const id = randomUUID();
  const inserted = await pool.query(
    `WITH added AS (
 INSERT INTO bridge.requests(id,actor,guild,action)
 SELECT $1,$2,$3,$4 WHERE (SELECT count(*) FROM bridge.requests WHERE actor=$2 AND created>now()-interval '60 seconds')<24
 RETURNING id) SELECT pg_notify('fernn_dashboard',id::text) FROM added`,
    [id, actor, guild, action],
  );
  if (!inserted.rowCount) return { ok: false, error: "limited" };
  const end = Date.now() + 14500;
  do {
    await delay(300);
    const { rows } = await pool.query<{ response: Reply | MediaReply | null }>(
      "SELECT response FROM bridge.requests WHERE actor=$1 AND id=$2",
      [actor, id],
    );
    if (rows[0]?.response) return rows[0].response;
  } while (Date.now() < end);
  return { ok: false, error: "unavailable" };
}
