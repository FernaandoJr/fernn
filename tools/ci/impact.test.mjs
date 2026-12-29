import assert from "node:assert/strict";
import { test } from "node:test";
import { impact, plan } from "./impact.mjs";

const both = { bot: true, web: true };
for (const [files, want] of [
  [["README.md", "docs/setup.md", ".github/pull_request_template.md"], { bot: false, web: false }],
  [["apps/bot/src/index.ts", "AGENTS.md"], { bot: true, web: false }],
  [["apps/web/app/page.tsx"], { bot: false, web: true }],
  [["apps/bot/scripts/catalog.ts", "apps/web/lib/commands.json"], both],
  [["packages/contract/index.ts"], both],
  [["packages/database/schema.ts"], both],
  [["packages/typescript-config/node.json"], both],
  [["pnpm-lock.yaml"], both],
  [[".github/workflows/ci.yml"], both],
  [["docs/runtime.ts"], both],
  [["unexpected"], both],
  [[], both],
])
  test("Escopo de " + (files.join(", ") || "commit vazio"), () =>
    assert.deepEqual(impact(files), want),
  );
test("Uma base inválida preserva as duas suítes", () => {
  for (const ref of [undefined, "0".repeat(40), "--help"]) assert.deepEqual(plan(ref), both);
});
