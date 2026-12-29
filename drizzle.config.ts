import { defineConfig } from "drizzle-kit";

// A geração só lê o esquema local. As credenciais ficam fora do Drizzle Kit.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/database/schema.ts",
  out: "./drizzle/migrations",
});
