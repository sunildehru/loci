import { locale } from "./i18n";
import { parseMeta, type Card } from "./types";

/** Camera timestamps encode a wall-clock date, not a viewer-local instant. */
export function cameraDate(timestamp: number, lang: string = locale()): string {
  return new Date(timestamp * 1000).toLocaleDateString(lang, {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

export function modifiedNewest(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => b.modified - a.modified || a.id - b.id);
}

function hash(value: string): number {
  let result = 2166136261;
  for (const c of value) result = Math.imul(result ^ c.charCodeAt(0), 16777619);
  return result >>> 0;
}

/** "IMG_2041 (1).jpg", "photo - Copy.png", "scan copy 2.jpg", "bild-kopie.jpg". */
export function looksLikeCopy(path: string): boolean {
  const name = path.split(/[\\/]/).pop() ?? path;
  return /\(\d+\)(\.[^.]+)?$|[ _-]copy( \d+)?(\.[^.]+)?$|\bcopy of\b|[ _-]kopie(\.[^.]+)?$/i.test(name);
}

/** Prefer photographs with actual annotations, and originals over copies. Stable across API ordering. */
export function dailyMemory(cards: Card[], today = new Date()): Card | null {
  const photos = cards.filter((card) => card.kind === "image");
  if (!photos.length) return modifiedNewest(cards)[0] ?? null;
  const annotated = photos.filter((card) => {
    const meta = parseMeta(card);
    return Boolean(card.excerpt.trim() || meta.camera || meta.lens || meta.taken_at || meta.gps);
  });
  const annotatedPool = annotated.length ? annotated : photos;
  const originals = annotatedPool.filter(card => !looksLikeCopy(card.path));
  const pool = originals.length ? originals : annotatedPool;
  const day = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
  return [...pool].sort((a, b) => {
    const score = (card: Card) => hash(`${day}:${card.id}:${card.path}`);
    return score(a) - score(b) || a.id - b.id;
  })[0];
}

export function shelfShare(files: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, files / total * 100)) : 0;
}

/** Two letters for a paper cover: the first letter or digit of the first two words that have one ("indexer.rs — the walker" → "IT"). */
export function initials(title: string): string {
  return title
    .split(/\s+/)
    .map(w => w.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .map(c => c.toLocaleUpperCase())
    .join("");
}
