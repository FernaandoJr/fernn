import { normalizeSearch } from "./sections";

// Search the label before its parent path and aliases. Every term must match.
function searchTerms(input: string) {
  return normalizeSearch(input).split(/\s+/u).filter(Boolean);
}

export function paletteScore(_id: string, search: string, keywords: string[] = []) {
  const [title = "", ...context] = keywords.map(normalizeSearch);
  const parts = searchTerms(search);
  if (!parts.length) return 1;
  if (title === normalizeSearch(search)) return 1;
  const path = context.join(" ");
  let score = 0;
  for (const word of parts) {
    if (title.startsWith(word)) score += 0.95;
    else if (title.includes(word)) score += 0.85;
    else if (path.includes(word)) score += 0.65;
    else return 0;
  }
  return score / parts.length;
}
