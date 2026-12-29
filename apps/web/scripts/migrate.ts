import { getMigrations } from "better-auth/db/migration";
import { createBackend } from "../lib/auth.ts";
const { pool, options } = createBackend(process.env);
try {
  if (
    (await pool.query<{ name: string }>("select current_schema() as name")).rows[0]?.name !== "web"
  )
    throw Error("web schema missing");
  const plan = await getMigrations(options);
  console.log("Better Auth", plan.toBeCreated.length, plan.toBeAdded.length);
  await plan.runMigrations();
} finally {
  await pool.end();
}
