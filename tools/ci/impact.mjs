import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const full = { bot: true, web: true };
const docs =
  /^(?:(?:README|CONTRIBUTING|AGENTS)\.md|docs\/.+\.md|\.github\/pull_request_template\.md)$/;

// A shared input or an unknown path always selects the complete pipeline.
export function impact(paths) {
  if (!paths.length) return full;
  let bot = false;
  let web = false;
  for (const file of paths) {
    if (docs.test(file)) continue;
    if (file.startsWith("apps/web/")) web = true;
    else if (file.startsWith("apps/bot/")) bot = true;
    else return full;
  }
  return { bot, web };
}

export function plan(base) {
  if (!/^[0-9a-f]{40}$/.test(base) || /^0+$/.test(base)) return full;
  try {
    // Treat a rename as a deletion and an addition so both owners run.
    const changes = execFileSync(
      "git",
      ["diff", "--no-renames", "--name-only", "-z", base, "HEAD", "--"],
      { encoding: "utf8" },
    );
    return impact(changes.split("\0").filter(Boolean));
  } catch {
    console.warn("Base indisponível. Executando a validação completa.");
    return full;
  }
}

if (import.meta.main) {
  const selected = plan(process.env.BASE_SHA);
  for (const [name, value] of Object.entries(selected)) {
    console.log(name, value);
    if (process.env.GITHUB_OUTPUT)
      appendFileSync(process.env.GITHUB_OUTPUT, name + "=" + value + "\n");
  }
}
