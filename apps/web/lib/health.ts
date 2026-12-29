import { backend } from "./auth";
export async function health() {
  try {
    const { pool } = backend();
    const { rows } = await pool.query<{ online: boolean }>(
      "SELECT EXISTS(SELECT 1 FROM bridge.heartbeat WHERE seen>now()-interval '60 seconds') AS online",
    );
    return { database: true, bot: rows[0]?.online === true };
  } catch {
    return { database: false, bot: false };
  }
}
