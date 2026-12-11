// Pure layout for the Timeline and Places views: month gaps, bar scaling,
// and an offline equirectangular projection fitted to the photos' extent.
import type { MonthBucket } from "./generated/MonthBucket";
import type { Place } from "./generated/Place";
import { locale } from "./i18n";

/** Every month from the newest to the oldest bucket, empty months included. */
export function fillMonths(buckets: MonthBucket[], max = 120): MonthBucket[] {
  if (!buckets.length) return [];
  const byMonth = new Map(buckets.map(b => [b.month, b]));
  const [ny, nm] = buckets[0].month.split("-").map(Number);
  const [oy, om] = buckets[buckets.length - 1].month.split("-").map(Number);
  const out: MonthBucket[] = [];
  let y = ny, m = nm;
  while ((y > oy || (y === oy && m >= om)) && out.length < max) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(byMonth.get(key) ?? { month: key, cards: 0, photos: 0 });
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

export function monthLabel(month: string, style: "short" | "long" = "short"): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString(locale(), { month: style === "long" ? "long" : "short", year: style === "long" ? "numeric" : undefined, timeZone: "UTC" });
}

/** Bar height in [min, 1] on a square-root scale, so one busy month does not flatten the rest. */
export function barScale(value: number, peak: number, min = 0.04): number {
  if (value <= 0 || peak <= 0) return 0;
  return Math.max(min, Math.sqrt(value / peak));
}

export type Bounds = { west: number; east: number; south: number; north: number };

/** The places' extent, padded, never smaller than ~2° so one city is not a single pixel. */
export function fitBounds(places: Pick<Place, "lat" | "lon">[], pad = 0.15, minSpan = 2): Bounds {
  if (!places.length) return { west: -180, east: 180, south: -60, north: 75 };
  let west = Math.min(...places.map(p => p.lon)), east = Math.max(...places.map(p => p.lon));
  let south = Math.min(...places.map(p => p.lat)), north = Math.max(...places.map(p => p.lat));
  const grow = (lo: number, hi: number, span: number): [number, number] => {
    const width = Math.max(hi - lo, span);
    const mid = (lo + hi) / 2;
    const half = (width * (1 + pad * 2)) / 2;
    return [mid - half, mid + half];
  };
  [west, east] = grow(west, east, minSpan);
  [south, north] = grow(south, north, minSpan);
  return {
    west: Math.max(-180, west), east: Math.min(180, east),
    south: Math.max(-85, south), north: Math.min(85, north),
  };
}

/** Project to [0,width]x[0,height], correcting longitude by the middle latitude. */
export function project(lat: number, lon: number, b: Bounds, width: number, height: number) {
  return {
    x: ((lon - b.west) / (b.east - b.west)) * width,
    y: ((b.north - lat) / (b.north - b.south)) * height,
  };
}

/** The aspect ratio a fitted region should be drawn at (equirectangular, cos-corrected). */
export function aspect(b: Bounds): number {
  const mid = ((b.north + b.south) / 2) * (Math.PI / 180);
  return ((b.east - b.west) * Math.cos(mid)) / (b.north - b.south);
}

export type Cluster = { lat: number; lon: number; places: Place[] };

/** Group places that would overlap on screen (grid cells of `cell` degrees). */
export function cluster(places: Place[], cell: number): Cluster[] {
  const cells = new Map<string, Place[]>();
  for (const p of places) {
    const key = `${Math.round(p.lat / cell)}:${Math.round(p.lon / cell)}`;
    cells.set(key, [...(cells.get(key) ?? []), p]);
  }
  return [...cells.values()].map(group => ({
    lat: group.reduce((s, p) => s + p.lat, 0) / group.length,
    lon: group.reduce((s, p) => s + p.lon, 0) / group.length,
    places: group,
  })).sort((a, b) => b.places.length - a.places.length);
}

/** Nice graticule step for a span in degrees. */
export function gridStep(span: number): number {
  for (const step of [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30]) if (span / step <= 8) return step;
  return 45;
}
