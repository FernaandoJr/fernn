import { fileURLToPath } from "node:url";
export const migrationsFolder = fileURLToPath(new URL("./drizzle/migrations", import.meta.url));
