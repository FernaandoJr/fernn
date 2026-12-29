import { auditLabels } from "../src/discord/audit.ts";
import { languages } from "../src/i18n/index.ts";
import { commands } from "../src/commands/registry.ts";
import { writeFileSync } from "node:fs";
import { locales } from "@fernn/contract";
type Item = {
  name: string;
  description?: string | undefined;
  name_localizations?: Partial<Record<string, string | null | undefined>> | null | undefined;
  description_localizations?: Partial<Record<string, string | null | undefined>> | null | undefined;
  options?: undefined | readonly (Item & { type: number })[];
};
type Command = {
  name: Record<string, string>;
  description: Record<string, string>;
  children: Command[];
};
const labels = (item: Item, field: "name" | "description") =>
  Object.fromEntries(
    locales.map((locale) => [
      locale,
      item[`${field}_localizations`]?.[locale] ?? item[field] ?? "",
    ]),
  );
function describe(item: Item): Command {
  return {
    name: labels(item, "name"),
    description: labels(item, "description"),
    children: (item.options ?? []).filter((o) => [1, 2].includes(o.type)).map(describe),
  };
}
writeFileSync(
  new URL("../apps/web/lib/commands.json", import.meta.url),
  JSON.stringify(commands.payload.map(describe)) + "\n",
);

writeFileSync(
  new URL("../apps/web/lib/audit-labels.json", import.meta.url),
  JSON.stringify(
    Object.fromEntries(languages.map((locale) => [locale, auditLabels(locale)])),
    null,
    2,
  ) + "\n",
);
