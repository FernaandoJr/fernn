import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parseSync, Visitor } from "oxc-parser";
import { format } from "prettier";
import { catalogs, defaultLanguage, languages } from "../src/i18n/index.ts";

const root = "src/i18n/locales";
const reference = catalogs[defaultLanguage].common;
const problems: string[] = [];
const parameters = (text: string) => (text.match(/{{\s*\w+(?:,\s*\w+)?\s*}}/g) ?? []).sort();

function inspectCatalog(language: string) {
  const path = join(root, language, "common.json");
  const source = readFileSync(path, "utf8");
  const parsed: unknown = JSON.parse(source);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(path);
  const keys = new Set<string>();
  // JSON.parse preserva apenas a última ocorrência de uma chave repetida.
  new Visitor({
    Property(property) {
      if (property.key.type !== "Literal" || typeof property.key.value !== "string") return;
      const key = property.key.value;
      if (keys.has(key)) problems.push(`${path}: chave repetida ${key}`);
      keys.add(key);
    },
  }).visit(parseSync("catalog.js", `(${source})`).program);
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!/^[a-z][a-zA-Z0-9]*$/.test(key) || !Object.hasOwn(reference, key))
      problems.push(`${path}: chave inesperada ${key}`);
    if (
      typeof value !== "string" ||
      !value.trim() ||
      /[{}]/.test(value.replace(/{{\s*\w+(?:,\s*\w+)?\s*}}/g, ""))
    )
      problems.push(`${path}: tradução inválida em ${key}`);
  }
  for (const [key, sourceText] of Object.entries(reference)) {
    const value: unknown = Object.getOwnPropertyDescriptor(parsed, key)?.value;
    if (typeof value !== "string") problems.push(`${path}: falta ${key}`);
    else if (parameters(value).join() !== parameters(sourceText).join())
      problems.push(`${path}: variáveis diferentes em ${key}`);
  }
}

for (const language of languages) inspectCatalog(language);
for (const directory of readdirSync(root, { withFileTypes: true })) {
  if (directory.isDirectory() && !languages.some((lng) => lng === directory.name))
    problems.push(`Idioma sem registro: ${directory.name}`);
}

const used = new Set<string>();
for (const path of readdirSync("src", { recursive: true, encoding: "utf8" })) {
  if (!path.endsWith(".ts") || path.endsWith(".d.ts")) continue;
  const source = readFileSync(join("src", path), "utf8");
  const ast = parseSync(path, source);
  if (ast.errors.length) throw new Error(`Erro de sintaxe em ${path}`);
  new Visitor({
    CallExpression({ callee, arguments: args }) {
      if (
        callee.type !== "MemberExpression" ||
        callee.computed ||
        callee.property.type !== "Identifier"
      )
        return;
      const method = callee.property.name;
      const first = args[0];
      if (method === "t") {
        if (first?.type !== "Literal" || typeof first.value !== "string")
          problems.push(`${path}: use uma chave literal`);
        else used.add(first.value);
      }
      if (
        [
          "setDescription",
          "setName",
          "setLabel",
          "setTitle",
          "setPlaceholder",
          "reply",
          "editReply",
          "followUp",
        ].includes(method) &&
        (first?.type === "Literal" || first?.type === "TemplateLiteral")
      )
        problems.push(`${path}: texto fixo em ${method}`);
    },
    Property({ key, value }) {
      if (
        key.type === "Identifier" &&
        key.name === "content" &&
        (value.type === "Literal" || value.type === "TemplateLiteral")
      )
        problems.push(`${path}: resposta sem tradução`);
    },
  }).visit(ast.program);
}

for (const key of used)
  if (!Object.hasOwn(reference, key)) problems.push(`Chave desconhecida: ${key}`);
for (const key of Object.keys(reference))
  if (!used.has(key)) problems.push(`Chave sem uso: ${key}`);

// Só os parâmetros precisam de tipos literais. Os textos ficam no JSON.
const signatures = Object.entries(reference).map(([key, value]) => {
  const fields = parameters(value);
  return `${key}: ${fields.length ? JSON.stringify(fields.join(" ")) : "string"};`;
});
const output = "src/i18n/resources.d.ts";
const definitions = await format(
  `// Gerado por pnpm run i18n:generate.
import "i18next";
declare module "i18next" {
 interface CustomTypeOptions {
  defaultNS:"common";
  strictKeyChecks:true;
  strictInterpolationChecks:true;
  keySeparator:false;
  resources:{common:{${signatures.join("\n")}}};
 }
}`,
  { parser: "typescript", printWidth: 100 },
);
if (process.argv.includes("--write") && !problems.length) writeFileSync(output, definitions);
else if (
  !existsSync(output) ||
  readFileSync(output, "utf8").replaceAll("\r\n", "\n") !== definitions
)
  problems.push("Atualize os tipos com pnpm run i18n:generate.");

if (problems.length) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else console.log(`i18n OK · ${languages.length} idiomas · ${used.size} chaves`);
