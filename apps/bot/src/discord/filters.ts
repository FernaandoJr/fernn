import { createHash } from "node:crypto";
import { domainToASCII } from "node:url";
import { i18n, type Language } from "../i18n/index.ts";

export const filters = [
  "flood",
  "repeat",
  "mentions",
  "invite",
  "links",
  "domains",
  "words",
  "caps",
  "emoji",
] as const;
export type Filter = (typeof filters)[number];
export const bounds = {
  flood: [3, 20],
  repeat: [2, 10],
  mentions: [1, 50],
  caps: [50, 100],
  emoji: [1, 50],
} as const;
export type Limit = keyof typeof bounds;
export type Protection = {
  mode: "off" | "simulate" | "delete";
  filters: Filter[];
  limits: Record<Limit, number>;
  words: string[];
  domains: string[];
  users: string[];
  roles: string[];
  channels: string[];
};
export function defaults(): Protection {
  return {
    mode: "off",
    filters: [],
    limits: { flood: 6, repeat: 3, mentions: 5, caps: 75, emoji: 10 },
    words: [],
    domains: [],
    users: [],
    roles: [],
    channels: [],
  };
}
export function filterNames(lng: Language): Record<Filter, string> {
  return {
    flood: i18n.t("filterFlood", { lng }),
    repeat: i18n.t("filterRepeat", { lng }),
    mentions: i18n.t("filterMentions", { lng }),
    invite: i18n.t("filterInvite", { lng }),
    links: i18n.t("filterLinks", { lng }),
    domains: i18n.t("filterDomains", { lng }),
    words: i18n.t("filterWords", { lng }),
    caps: i18n.t("filterCaps", { lng }),
    emoji: i18n.t("filterEmoji", { lng }),
  };
}
export const usesContent = (filter: Filter) => filter !== "flood" && filter !== "mentions";
function clean(text: string) {
  return text
    .normalize("NFKC")
    .replaceAll(/[\u200B\u200C\u2060\uFEFF]/gu, "")
    .trim()
    .replaceAll(/\s+/gu, " ");
}
function tokens(text: string) {
  return clean(text)
    .toLowerCase()
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function domain(text: string) {
  if (!/^[\p{L}\p{N}.-]+$/u.test(text)) return "";
  const name = domainToASCII(text.toLowerCase()).replace(/\.$/, "");
  if (
    !name.includes(".") ||
    name.length > 253 ||
    name.split(".").some((part) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
  )
    return "";
  return name;
}
export function parseList(type: "words" | "domains", text: string) {
  const result = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const value = type === "words" ? tokens(raw) : domain(raw.trim());
    if (!value || value.length > 80) return;
    result.add(value);
  }
  if (result.size <= 50) return [...result];
}
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
function emojiCount(text: string) {
  let count = 0;
  const plain = text.replaceAll(/<a?:[a-zA-Z0-9_]+:\d+>/g, () => {
    count++;
    return " ";
  });
  for (const { segment } of graphemes.segment(plain)) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(segment)) count++;
  }
  return count;
}
function urls(text: string) {
  const found: URL[] = [];
  const pattern =
    /(?<![\p{L}\p{N}@_.-])(?:https?:\/\/[^\s<>]+|(?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,63}(?::\d+)?(?:[/?#][^\s<>]*)?)/giu;
  for (const [match] of text.matchAll(pattern)) {
    const raw = match.replace(/[),.!?;:*\x60|]+$/g, "");
    const url = URL.parse(/^https?:\/\//i.test(raw) ? raw : "https://" + raw);
    if (url?.hostname) found.push(url);
  }
  return found;
}
export function inspectText(config: Protection, text: string) {
  const hit: Filter[] = [];
  const active = (key: Filter) => config.filters.includes(key);
  const value = clean(text);
  if (!value) return hit;
  if (active("links") || active("domains") || active("invite")) {
    const links = urls(value);
    if (active("links") && links.length) hit.push("links");
    const blocked = new Set(config.domains);
    for (const url of links) {
      const host = url.hostname.replace(/\.$/, "");
      if (
        active("invite") &&
        ((/^(?:www\.)?discord\.gg$/.test(host) && /^\/[^/]+/.test(url.pathname)) ||
          (/^(?:(?:www|canary|ptb)\.)?discord(?:app)?\.com$/.test(host) &&
            /^\/invite\/[^/]+/i.test(url.pathname)))
      )
        hit.push("invite");
      if (active("domains")) {
        if (host.length > 253) continue;
        const labels = host.split(".");
        for (let i = 0; i < labels.length - 1; i++)
          if (blocked.has(labels.slice(i).join("."))) {
            hit.push("domains");
            break;
          }
      }
    }
  }
  if (active("words")) {
    const phrase = " " + tokens(value) + " ";
    if (config.words.some((word) => phrase.includes(" " + word + " "))) hit.push("words");
  }
  if (active("caps")) {
    const visible = value.replaceAll(/<a?:\w+:\d+>|https?:\/\/\S+/gi, " ");
    const letters = visible.match(/[\p{Lu}\p{Ll}]/gu) ?? [];
    if (
      letters.length >= 12 &&
      letters.filter((c) => /\p{Lu}/u.test(c)).length * 100 >= letters.length * config.limits.caps
    )
      hit.push("caps");
  }
  if (active("emoji") && emojiCount(value) > config.limits.emoji) hit.push("emoji");
  return [...new Set(hit)];
}

type Sample = { id: string; time: number; digest: string };
type Bucket = { revision: number; messages: Sample[] };
// Somente impressões digitais efêmeras. O contador é compartilhado entre canais do mesmo servidor.
export function traffic() {
  const buckets = new Map<string, Bucket>();
  let cleanup: NodeJS.Timeout | undefined;
  function sweep() {
    const cutoff = Date.now() - 30000;
    for (const [key, bucket] of buckets) {
      bucket.messages = bucket.messages.filter((item) => item.time > cutoff);
      if (!bucket.messages.length) buckets.delete(key);
    }
    cleanup = buckets.size ? setTimeout(sweep, 10000).unref() : undefined;
  }
  return (
    key: string,
    revision: number,
    config: Protection,
    id: string,
    text: string,
    edit: boolean,
    now = Date.now(),
  ) => {
    const previous = buckets.get(key);
    const messages =
      previous?.revision === revision
        ? previous.messages.filter((item) => item.time > now - 30000)
        : [];
    const duplicate = messages.find((m) => m.id === id);
    if (duplicate && !edit) return undefined;
    const value = config.filters.includes("repeat") ? clean(text).toLowerCase() : "";
    const digest = value ? createHash("sha256").update(value).digest("base64") : "";
    if (duplicate) duplicate.digest = digest;
    else if (!edit) messages.push({ id, time: now, digest });
    const hits: Filter[] = [];
    if (
      !edit &&
      config.filters.includes("flood") &&
      messages.filter((m) => m.time > now - 10000).length >= config.limits.flood
    )
      hits.push("flood");
    if (digest && messages.filter((m) => m.digest === digest).length >= config.limits.repeat)
      hits.push("repeat");
    buckets.delete(key);
    if (buckets.size >= 10000) buckets.delete(buckets.keys().next().value!);
    buckets.set(key, { revision, messages: messages.slice(-64) });
    cleanup ??= setTimeout(sweep, 10000).unref();
    return hits;
  };
}

export function protectionIssue(draft: Protection, content: boolean, hasPrivateLog: () => boolean) {
  if (draft.mode === "off") return;
  if (!draft.filters.length) return "guardChoose";
  if (!content && draft.filters.some(usesContent)) return "guardContent";
  if (
    (draft.filters.includes("words") && !draft.words.length) ||
    (draft.filters.includes("domains") && !draft.domains.length)
  )
    return "guardListMissing";
  if (draft.mode === "simulate" && !hasPrivateLog()) return "guardNoLogs";
}
