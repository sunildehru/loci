// The front page's figures, computed from the library and kept pure so the
// drawing code only draws.
import type { DayBucket } from "./generated/DayBucket";
import type { MonthBucket } from "./generated/MonthBucket";
import type { ModelStatus } from "./types";

/** The twelve calendar months ending with `now`'s month, oldest first, zero where nothing was made. */
export function lastTwelveMonths(buckets: readonly MonthBucket[], now: Date): MonthBucket[] {
  const byMonth = new Map(buckets.map(b => [b.month, b]));
  const out: MonthBucket[] = [];
  for (let back = 11; back >= 0; back--) {
    const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    out.push(byMonth.get(key) ?? { month: key, cards: 0, photos: 0 });
  }
  return out;
}

/** A small deterministic hash, so a shelf's spines look the same on every visit. */
function hash(n: number): number {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 0xffffffff;
}

export type SpineShape = { height: number; width: number; tone: number; bands: boolean };

/**
 * The volumes drawn for one shelf: one per file up to `max`, varied in height,
 * width and shade like real books, the same every time for the same shelf.
 */
export function spinesFor(shelfId: number, files: number, max = 28): SpineShape[] {
  const n = Math.max(1, Math.min(files, max));
  return Array.from({ length: n }, (_, i) => {
    const a = hash(shelfId * 131 + i * 7 + 1);
    const b = hash(shelfId * 977 + i * 13 + 3);
    return {
      height: Math.round(62 + a * 34),       // % of the shelf's height
      width: Math.round(7 + b * 7),           // px
      tone: Math.round((a - 0.5) * 24),       // lighten or darken the cloth, in %
      bands: b > 0.35,
    };
  });
}

export type Share = { kind: string; files: number; share: number };

/** The library's composition by kind, largest first, with each kind's share of the whole. */
export function composition(byKind: Readonly<Record<string, number>>): Share[] {
  const entries = Object.entries(byKind).filter(([, n]) => n > 0);
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  return entries
    .map(([kind, files]) => ({ kind, files, share: total ? files / total : 0 }))
    .sort((x, y) => y.files - x.files || x.kind.localeCompare(y.kind));
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The seven local days ending today, oldest first, with each day's changed files. */
export function lastSevenDays(buckets: readonly DayBucket[], now: Date): { day: string; date: Date; cards: number }[] {
  const byDay = new Map(buckets.map(b => [b.day, b.cards]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i));
    const day = dayKey(date);
    return { day, date, cards: byDay.get(day) ?? 0 };
  });
}

export type NextStep =
  | { kind: "embed-photos"; n: number }
  | { kind: "embed-passages"; n: number }
  | { kind: "get-meaning" }
  | null;

/**
 * The one thing most worth doing next to make the library more findable, or
 * nothing. Only work the reader can start from here is offered, and only
 * when there is something for it to do.
 */
export function nextStep(status: ModelStatus | null, images: number): NextStep {
  if (!status) return null;
  const photos = images - status.embedded_images;
  if (status.visual && photos > 0) return { kind: "embed-photos", n: photos };
  const passages = status.chunks - status.text_vectors;
  if (status.text && passages > 0) return { kind: "embed-passages", n: passages };
  if (!status.text && status.chunks > 0) return { kind: "get-meaning" };
  return null;
}
