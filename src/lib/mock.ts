// A sample library used by the browser preview. In the desktop build every
// call below goes to the Rust engine instead.
import { KINDS } from "./types";
import type { Query } from "./generated/Query";
import type { Collection } from "./generated/Collection";
import type { ShelfRules } from "./generated/ShelfRules";
import type { SearchResult } from "./bridge";
import type {
  Card,
  CardDetail,
  DownloadProgress,
  Hit,
  IndexReport,
  LibraryState,
  Kind,
  ModelStatus,
  Progress,
  Shelf,
  Stats,
  VisualProgress,
} from "./types";

/** Builds a photo's metadata block with EXIF fields. */
const photo = (o: Record<string, unknown>) =>
  JSON.stringify({ width: 1200, height: 800, ...o });

const now = () => Math.floor(Date.now() / 1000);
const H = 3600;
const D = 86400;

type Seed = Omit<Card, "id" | "shelf_id" | "modified"> & { shelf: number; age: number };

/** Seconds since `now` to this calendar date `years` ago (leap-day safe). */
export function yearsAgo(years: number, from = new Date()): number {
  const then = new Date(from);
  then.setFullYear(from.getFullYear() - years);
  return Math.round((from.getTime() - then.getTime()) / 1000);
}

const seeds: Seed[] = [
  {
    shelf: 1,
    title: "Outage prediction with solar and battery storage",
    path: "/Users/sunildehru/Research/energy/outage-prediction.md",
    ext: "md",
    kind: "doc",
    meta: "{}",
    size: 8420,
    excerpt:
      "A framework for predicting power outages from weather, grid telemetry and rooftop solar adoption. Battery storage changes the failure curve more than generation does.",
    age: 2 * H,
  },
  {
    shelf: 1,
    title: "Attention Is All You Need — reading notes",
    path: "/Users/sunildehru/Research/papers/attention-notes.pdf",
    ext: "pdf",
    kind: "pdf",
    meta: '{"pages":15,"scanned":false}',
    size: 2_411_000,
    excerpt:
      "The transformer replaces recurrence entirely with self-attention. Multi-head attention lets the model attend to information from different representation subspaces at different positions.",
    age: 6 * H,
  },
  {
    shelf: 4,
    title: "Whiteboard — why local-first",
    path: "/Users/sunildehru/Pictures/whiteboard-local-first.jpg",
    ext: "jpg",
    kind: "image",
    meta: photo({
      ocr: true,
      ocr_engine: "apple-vision",
      visual: true,
      camera: "iPhone 15 Pro",
      lens: "Main camera · 24 mm",
      aperture: "f/1.8",
      exposure: "1/60 s",
      iso: 125,
      taken_at: now() - 9 * H,
    }),
    size: 208_216,
    excerpt:
      "WHY LOCAL? no cloud · no lock-in · speed · < 50ms · privacy. Sync is a hard problem; ownership is the feature.",
    age: 9 * H,
  },
  {
    shelf: 3,
    title: "indexer.rs — the shelf walker",
    path: "/Users/sunildehru/work/mnemoteca/crates/mnemoteca-core/src/indexer.rs",
    ext: "rs",
    kind: "code",
    meta: "{}",
    size: 9140,
    excerpt:
      "WalkDir walks each shelf, skipping hidden folders and build artifacts. Every file becomes a card; photos are read by the first working local OCR engine, binaries are scanned for printable runs.",
    age: 26 * H,
  },
  {
    shelf: 1,
    title: "Q3 experiment results",
    path: "/Users/sunildehru/Research/experiments/Q3-results.xlsx",
    ext: "xlsx",
    kind: "sheet",
    meta: "{}",
    size: 84_000,
    excerpt:
      "Run 12 | rerank on | recall@10 0.81 | p95 46ms. Run 13 | rerank off | recall@10 0.74 | p95 31ms. The sketch re-ranker buys seven points of recall for fifteen milliseconds.",
    age: 2 * D,
  },
  {
    shelf: 3,
    title: "Mnemoteca — demo day deck",
    path: "/Users/sunildehru/work/mnemoteca/deck/demo-day.pptx",
    ext: "pptx",
    kind: "slide",
    meta: '{"pages":12}',
    size: 6_200_000,
    excerpt:
      "A library for your memory. Every file on this machine, searchable in milliseconds. No account. Optional models download only on request. Private by architecture, not by promise.",
    age: 3 * D,
  },
  {
    shelf: 2,
    title: "Meeting notes — brand direction",
    path: "/Users/sunildehru/Notes/brand-direction.docx",
    ext: "docx",
    kind: "doc",
    meta: '{"author":"Sunil Dehru"}',
    size: 34_000,
    excerpt:
      "Ink and parchment. Garamond for display, Inter for the interface. The logo is a shelf of books with one leaning — the memory that doesn't fit the grid.",
    age: 4 * D,
  },

  {
    shelf: 4,
    title: "Book cover — The Memory Palace",
    path: "/Users/sunildehru/Pictures/library/memory-palace.jpg",
    ext: "jpg",
    kind: "image",
    meta: photo({
      ocr: true,
      ocr_engine: "apple-vision",
      visual: true,
      camera: "Sony A7 IV",
      lens: "FE 35mm F1.4",
      aperture: "f/2.0",
      exposure: "1/200 s",
      iso: 200,
      taken_at: now() - 6 * D,
    }),
    size: 171_693,
    excerpt: "THE MEMORY PALACE — a field guide to remembering everything",
    age: 6 * D,
  },
  {
    shelf: 4,
    title: "Aerial — Bengaluru at dusk",
    path: "/Users/sunildehru/Pictures/trips/bengaluru-dusk.jpg",
    ext: "jpg",
    kind: "image",
    meta: photo({
      ocr: false,
      visual: true,
      camera: "DJI Air 3",
      lens: "24 mm",
      aperture: "f/2.8",
      exposure: "1/500 s",
      iso: 100,
      taken_at: now() - 8 * D,
      gps: { lat: 12.9716, lon: 77.5946 },
    }),
    size: 67_189,
    excerpt: "Aerial photograph, evening light over the city grid.",
    age: 8 * D,
  },
  {
    shelf: 1,
    title: "A Path Towards Autonomous Machine Intelligence",
    path: "/Users/sunildehru/Research/papers/lecun-2022.pdf",
    ext: "pdf",
    kind: "pdf",
    meta: '{"pages":62,"scanned":false}',
    size: 5_800_000,
    excerpt:
      "A proposed architecture for autonomous intelligence based on a world model, a critic and a configurator. Energy-based models sit at the centre of the proposal.",
    age: 9 * D,
  },
  {
    shelf: 3,
    title: "bridge.ts — the invoke layer",
    path: "/Users/sunildehru/work/mnemoteca/src/lib/bridge.ts",
    ext: "ts",
    kind: "code",
    meta: "{}",
    size: 4100,
    excerpt:
      "Every Tauri command the UI needs in one typed module, with a browser mock so the interface can be developed and reviewed without a native build.",
    age: 10 * D,
  },
  {
    shelf: 3,
    title: "README — ForgeProof SIH26",
    path: "/Users/sunildehru/work/forgeproof/README.md",
    ext: "md",
    kind: "doc",
    meta: "{}",
    size: 12_800,
    excerpt:
      "A verification layer for AI-generated CAD. Renders, compares against intent, and flags geometric drift before parts are cut.",
    age: 11 * D,
  },
  {
    shelf: 2,
    title: "budget.csv",
    path: "/Users/sunildehru/Notes/finance/budget.csv",
    ext: "csv",
    kind: "sheet",
    meta: "{}",
    size: 2400,
    excerpt: "month,category,planned,actual\nJan,hardware,12000,11400\nJan,domains,2400,1800",
    age: 12 * D,
  },
  {
    shelf: 3,
    title: "ISL Live — pitch deck",
    path: "/Users/sunildehru/work/isl-live/pitch.pptx",
    ext: "pptx",
    kind: "slide",
    meta: '{"pages":9}',
    size: 4_100_000,
    excerpt:
      "Real-time Indian Sign Language translation. On-device landmark extraction, sequence model, speech output.",
    age: 13 * D,
  },
  {
    shelf: 2,
    title: "Voice memo — the recall idea",
    path: "/Users/sunildehru/Notes/voice/recall-idea.m4a",
    ext: "m4a",
    kind: "media",
    meta: "{}",
    size: 3_200_000,
    excerpt: "video and audio are listed but not transcribed",
    age: 14 * D,
  },
  {
    shelf: 3,
    title: "dataset-export-2026",
    path: "/Users/sunildehru/work/isl-live/data/dataset-export-2026.zip",
    ext: "zip",
    kind: "archive",
    meta: '{"entries":412}',
    size: 88_000_000,
    excerpt: "Archive contents: landmarks/, videos/, labels.csv, README.txt",
    age: 15 * D,
  },
  {
    shelf: 3,
    title: "Mnemoteca brand guide",
    path: "/Users/sunildehru/work/mnemoteca/BRAND.md",
    ext: "md",
    kind: "doc",
    meta: "{}",
    size: 7_900,
    excerpt:
      "Quiet confidence. The product should feel like a reading room, not a dashboard. Bronze is the accent; oxblood marks errors and destructive actions.",
    age: 16 * D,
  },
  {
    shelf: 4,
    title: "Sketch — the retrieval pipeline",
    path: "/Users/sunildehru/Pictures/sketches/retrieval-pipeline.jpg",
    ext: "jpg",
    kind: "image",
    meta: photo({
      ocr: true,
      ocr_engine: "paddleocr",
      visual: true,
      camera: "iPhone 15 Pro",
      aperture: "f/2.2",
      exposure: "1/30 s",
      iso: 400,
      taken_at: now() - 17 * D,
    }),
    size: 192_364,
    excerpt: "retrieval pipeline — query → FTS5 candidates → sketch re-rank → card",
    age: 17 * D,
  },
  {
    shelf: 1,
    title: "Solar forecasting — a review",
    path: "/Users/sunildehru/Research/energy/solar-forecasting-review.pdf",
    ext: "pdf",
    kind: "pdf",
    meta: '{"pages":34,"scanned":false}',
    size: 3_300_000,
    excerpt:
      "Numerical weather prediction remains the strongest baseline for day-ahead solar forecasting; gradient boosting wins on intra-day horizons.",
    age: 18 * D,
  },
  {
    shelf: 2,
    title: "Reading list — memory systems",
    path: "/Users/sunildehru/Notes/reading/memory-systems.md",
    ext: "md",
    kind: "doc",
    meta: "{}",
    size: 5_200,
    excerpt:
      "Yates, The Art of Memory. Bush, As We May Think. Engelbart, Augmenting Human Intellect. The through-line: external structure beats internal recall.",
    age: 19 * D,
  },
  {
    shelf: 3,
    title: "search.rs — BM25 and the sketch re-rank",
    path: "/Users/sunildehru/work/mnemoteca/crates/mnemoteca-core/src/store.rs",
    ext: "rs",
    kind: "code",
    meta: "{}",
    size: 19_800,
    excerpt:
      "FTS5 BM25 produces candidates, then a hashed-embedding cosine is blended into the score. Results are de-duplicated per card and truncated to the requested limit.",
    age: 20 * D,
  },
  {
    shelf: 4,
    title: "Portrait — team offsite",
    path: "/Users/sunildehru/Pictures/people/offsite-portrait.jpg",
    ext: "jpg",
    kind: "image",
    meta: photo({
      ocr: false,
      visual: true,
      camera: "Sony A7 IV",
      lens: "FE 85mm F1.8",
      aperture: "f/1.8",
      exposure: "1/250 s",
      iso: 100,
      taken_at: now() - 21 * D,
    }),
    size: 130_306,
    excerpt: "Portrait photograph from the team offsite.",
    age: 21 * D,
  },
  {
    shelf: 1,
    title: "FaceChain — notes on identity-preserving portraits",
    path: "/Users/sunildehru/Research/papers/facechain-notes.md",
    ext: "md",
    kind: "doc",
    meta: "{}",
    size: 6_100,
    excerpt:
      "A LoRA trained on a handful of portraits, combined with a face restoration step, produces a consistent character across prompts.",
    age: 22 * D,
  },
  {
    shelf: 4,
    title: "Receipt — the print shop",
    path: "/Users/sunildehru/Pictures/receipts/print-shop-042.jpg",
    ext: "jpg",
    kind: "image",
    meta: photo({
      ocr: true,
      ocr_engine: "apple-vision",
      visual: true,
      camera: "Fujifilm X100V",
      lens: "23 mm",
      aperture: "f/2.8",
      exposure: "1/125 s",
      iso: 320,
      taken_at: now() - 5 * D,
      gps: { lat: 12.9716, lon: 77.5946 },
    }),
    size: 235_431,
    excerpt: "TOTAL 42.00 · 24 sheets · risograph · collected 14:20",
    age: 5 * D,
  },
  {
    shelf: 3,
    title: "print-shop-042 (1)",
    path: "/Users/sunildehru/Downloads/print-shop-042 (1).jpg",
    ext: "jpg",
    kind: "image",
    meta: photo({
      ocr: true,
      ocr_engine: "apple-vision",
      visual: true,
      camera: "Fujifilm X100V",
      lens: "23 mm",
      aperture: "f/2.8",
      exposure: "1/125 s",
      iso: 320,
      taken_at: now() - 5 * D,
      gps: { lat: 12.9716, lon: 77.5946 },
    }),
    size: 235_431,
    excerpt: "TOTAL 42.00 · 24 sheets · risograph · collected 14:20",
    age: 41 * D,
  },
  {
    shelf: 2,
    title: "Journal — the week the library began",
    path: "/Users/sunildehru/Notes/journal/library-week-one.md",
    ext: "md",
    kind: "doc",
    meta: "{}",
    size: 3_400,
    excerpt: "Pointed the first prototype at ten years of notes. It found the bike-shop receipt in four seconds. Keep it local; keep it quiet.",
    age: yearsAgo(1),
  },
  {
    shelf: 1,
    title: "Reading notes — The Art of Memory",
    path: "/Users/sunildehru/Research/reading/art-of-memory.md",
    ext: "md",
    kind: "doc",
    meta: "{}",
    size: 5_100,
    excerpt: "Yates on memory palaces: places as the scaffolding of recall. A library is a building you can walk through.",
    age: yearsAgo(2),
  },
];

const shelves: Shelf[] = [
  { id: 1, name: "Research", path: "/Users/sunildehru/Research", cards: 128, indexed_at: now() - 2 * H },
  { id: 2, name: "Notes", path: "/Users/sunildehru/Notes", cards: 64, indexed_at: now() - 5 * H },
  { id: 3, name: "Work", path: "/Users/sunildehru/work", cards: 212, indexed_at: now() - 26 * H },
  { id: 4, name: "Photos", path: "/Users/sunildehru/Pictures", cards: 86, indexed_at: now() - 3 * D },
];

export const cards: Card[] = seeds.map((s, i) => ({
  id: i + 1,
  shelf_id: s.shelf,
  title: s.title,
  path: s.path,
  ext: s.ext,
  kind: s.kind,
  meta: s.meta,
  size: s.size,
  modified: now() - s.age,
  excerpt: s.excerpt,
}));

function shelfName(id: number) {
  return shelves.find((s) => s.id === id)?.name ?? "";
}

function photoIds() { return cards.filter(c => c.kind === "image").map(c => c.id); }
const embedded = new Set(photoIds().slice(0, 4));
const passages = (c: Card) => c.excerpt.trim() ? 1 : 0;
const shelfList = () => shelves.map(s => ({...s, cards: cards.filter(c => c.shelf_id === s.id).length}));
export function addShelf(name: string, path: string): Shelf[] {
  if (shelves.some(s => s.path === path)) throw new Error('That folder already has a shelf.');
  shelves.push({id: Math.max(0, ...shelves.map(s => s.id)) + 1, name, path, indexed_at: null, cards: 0});
  return shelfList();
}
export function removeShelf(id: number): Shelf[] {
  const i = shelves.findIndex(s => s.id === id);
  if (i >= 0) shelves.splice(i, 1);
  for (let n = cards.length - 1; n >= 0; n--) if (cards[n].shelf_id === id) { embedded.delete(cards[n].id); cards.splice(n, 1); }
  return shelfList();
}
export function stats(): Stats {
  const by_kind: Record<string, number> = {};
  for (const c of cards) by_kind[c.kind] = (by_kind[c.kind] ?? 0) + 1;
  return {
    shelves: shelves.length, cards: cards.length, by_kind,
    chunks: cards.reduce((sum,c) => sum + passages(c), 0), bytes: cards.reduce((sum,c) => sum + c.size, 0),
    last_indexed: Math.max(0, ...shelves.map(s => s.indexed_at ?? 0)) || null,
    ocr: true, ocr_engine: "apple-vision", visual: embedded.size,
  };
}

export function libraryState(): LibraryState {
  return { shelves: shelfList(), stats: stats(), recent: recent() };
}

function markTerms(text: string, terms: string[], window = 220): string {
  const lower = text.toLowerCase();
  let at = -1;
  for (const t of terms) {
    const i = lower.indexOf(t);
    if (i >= 0 && (at === -1 || i < at)) at = i;
  }
  if (at === -1) return text.length > window ? text.slice(0, window) + "…" : text;
  const start = Math.max(0, at - 60);
  const slice = text.slice(start, start + window);
  let out = slice;
  for (const t of terms) {
    if (t.length < 2) continue;
    const re = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    out = out.replace(re, (m) => `«${m}»`);
  }
  return (start > 0 ? "…" : "") + out + (start + window < text.length ? "…" : "");
}

/** Words a vision model would associate with each demo photo. */
const visualTags: Record<string, string> = {
  whiteboard: "whiteboard notes diagram sketch local first",
  receipt: "receipt paper shop purchase print",
  "memory-palace": "book cover reading shelf",
  bengaluru: "city aerial skyline dusk bengaluru",
  "retrieval-pipeline": "diagram sketch pipeline flow",
  portrait: "portrait person face team",
};

export function search(query: string, limit = 40, shelfId: number | null = null, kind: Kind | null = null): Hit[] {
  const q = query.trim();
  if (!q) return [];
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const scope = cards.filter(c => (shelfId === null || c.shelf_id === shelfId) && (!kind || c.kind === kind));
  const hits: Hit[] = [];
  for (const c of scope) {
    const title = c.title.toLowerCase();
    const m = JSON.parse(c.meta);
    const body = [c.excerpt, m.camera, m.lens, m.exposure, m.aperture].filter(Boolean).join(" ").toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (title.includes(t)) score += 5;
      if (body.includes(t)) score += 2;
      if (c.path.toLowerCase().includes(t)) score += 1;
    }
    if (score === 0) continue;
    hits.push({
      card_id: c.id,
      chunk_id: c.id,
      title: c.title,
      path: c.path,
      ext: c.ext,
      kind: c.kind,
      snippet: markTerms(c.excerpt, terms),
      score,
      shelf_id: c.shelf_id,
      shelf_name: shelfName(c.shelf_id),
      channels: ["lexical"], more_passages: 0,
    });
  }
  // Visual matches: photos whose look fits the query even without the words.
  for (const c of scope) {
    if (!embedded.has(c.id) || hits.some((h) => h.card_id === c.id)) continue;
    const key = Object.keys(visualTags).find((k) => c.path.includes(k));
    const tags = key ? visualTags[key] : "";
    const match = terms.filter((t) => tags.includes(t));
    if (!match.length) continue;
    hits.push({
      card_id: c.id,
      chunk_id: 0,
      title: c.title,
      path: c.path,
      ext: c.ext,
      kind: c.kind,
      snippet: `Visually similar · ${match.join(", ")}`,
      score: 3.5,
      shelf_id: c.shelf_id,
      shelf_name: shelfName(c.shelf_id),
      channels: ["visual"], more_passages: 0,
    });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function modelStatus(): ModelStatus {
  return {
    paddle: true,
    visual: true,
    ocr_engine: "apple-vision",
    engines: ["apple-vision", "paddleocr"],
    paddle_bytes: 13_712_535,
    visual_bytes: 155_845_627,
    embedded_images: embedded.size,
    text: textModel.ready,
    text_bytes: 34_725_822,
    text_vectors: textModel.embedded ? cards.length : 0,
    chunks: cards.length,
  };
}

// Sample-mode meaning model: "downloaded" and "embedded" only on request.
const textModel = { ready: false, embedded: false };

export function simulateTextIndex(onProgress?: (p: { done: number; total: number }) => void): Promise<number> {
  const total = cards.length;
  return new Promise(resolve => {
    let done = 0;
    const timer = window.setInterval(() => {
      done = Math.min(total, done + 4);
      onProgress?.({ done, total });
      if (done >= total) { window.clearInterval(timer); textModel.embedded = true; resolve(total); }
    }, 120);
  });
}

export function simulateDownload(
  kind: "ocr" | "visual" | "text",
  onProgress?: (p: DownloadProgress) => void,
): Promise<void> {
  const total = kind === "ocr" ? 13_712_535 : kind === "text" ? 34_725_822 : 155_845_627;
  const name = kind === "ocr" ? "paddle-rec-en.onnx" : kind === "text" ? "text-bge-small.onnx" : "clip-vision.onnx";
  return new Promise((resolve) => {
    let done = 0;
    const timer = window.setInterval(() => {
      done = Math.min(total, done + total / 24);
      onProgress?.({ file: name, file_index: 0, file_count: kind === "visual" ? 3 : 2, done, total });
      if (done >= total) {
        window.clearInterval(timer);
        if (kind === "text") textModel.ready = true;
        resolve();
      }
    }, 70);
  });
}

export function simulateVisualIndex(onProgress?: (p: VisualProgress) => void, shelfId: number | null = null): Promise<number> {
  const pending = cards.filter(c => c.kind === "image" && (shelfId === null || c.shelf_id === shelfId) && !embedded.has(c.id)).map(c => c.id);
  return new Promise((resolve) => {
    if (!pending.length) return resolve(0);
    let done = 0;
    const timer = window.setInterval(() => {
      embedded.add(pending[done++]);
      onProgress?.({ done, total: pending.length });
      if (done === pending.length) { window.clearInterval(timer); resolve(done); }
    }, 180);
  });
}

const demoImage = (path: string): string => {
  const p = path.toLowerCase();
  if (p.includes("whiteboard")) return "/demo/whiteboard.jpg";
  if (p.includes("receipt") || p.includes("print-shop")) return "/demo/receipt.jpg";
  if (p.includes("memory-palace")) return "/demo/book.jpg";
  if (p.includes("bengaluru")) return "/demo/city.jpg";
  if (p.includes("retrieval-pipeline")) return "/demo/diagram.jpg";
  if (p.includes("portrait")) return "/demo/portrait.jpg";
  return "/demo/diagram.jpg";
};

export function imageFor(path: string): string {
  return demoImage(path);
}

export function detail(id: number): CardDetail | null {
  const card = cards.find((c) => c.id === id);
  if (!card) return null;
  const resolved = card.kind === 'image' ? { ...card, meta: JSON.stringify({ ...JSON.parse(card.meta), visual: embedded.has(id) }) } : card;
  return { card: resolved, body: card.excerpt, chunks: passages(card) };
}

export function recent(limit = 40, shelfId: number | null = null): Card[] {
  return cards.filter(c => shelfId === null || c.shelf_id === shelfId).sort((a, b) => b.modified - a.modified).slice(0, limit).map(c => detail(c.id)!.card);
}

/** Browser-only example of an incremental scan; never reads local files. */
export function simulateIndex(shelfId: number, onProgress: (p: Progress) => void, done: (report: IndexReport) => void): () => void {
  const shelf = shelves.find(s => s.id === shelfId);
  const entries = cards.filter(c => c.shelf_id === shelfId);
  const start = Date.now(); let seen = 0; let settled = false;
  const finish = (cancelled: boolean) => {
    if (settled) return;
    settled = true; window.clearInterval(timer);
    if (!cancelled && shelf) shelf.indexed_at = now();
    done({ shelf_id: shelfId, indexed: 0, updated: 0, skipped: seen, removed: 0, moved: 0, by_kind: {}, embedded: 0, errors: [], duration_ms: Date.now() - start, cancelled });
  };
  const timer = window.setInterval(() => {
    const c = entries[seen];
    if (c) { seen++; onProgress({ seen, indexed: 0, skipped: seen, queued: entries.length, failed: 0, current: c.path }); }
    if (seen >= entries.length) finish(false);
  }, 260);
  return () => finish(true);
}

// ---- sample-mode query language, curation and collections -------------
// A small mirror of the engine's query language so the browser demo can
// show filters and chips. It is not the engine: no FTS, no models.

const sampleTags = new Map<number, string[]>();
const sampleNotes = new Map<number, string>();
// Two sample collections: one gathered by hand, one kept by a search.
let sampleCollections: Collection[] = [
  { id: 1, name: "Brand & launch", query: null, cards: 0, created_at: now() - 3 * D },
  { id: 2, name: "Receipts", query: "receipt kind:image", cards: 0, created_at: now() - 2 * D },
];
const sampleMembers = new Map<number, number[]>([[1, cards.filter(c => /brand|deck|whiteboard|memory palace/i.test(c.title)).map(c => c.id)]]);
const sampleRules = new Map<number, ShelfRules>();
let nextCollection = 3;

export function parseSampleQuery(input: string): Query {
  const q: Query = { terms: [], phrases: [], excluded: [], kinds: [], exts: [], shelves: [], tags: [], after: null, before: null, min_size: null, max_size: null, has: [] };
  const re = /(-?)"([^"]*)"?|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    if (m[2] !== undefined) { const words = m[2].toLowerCase().split(/\W+/).filter(Boolean).join(" "); if (!words) continue; if (m[1]) q.excluded.push(words); else if (words.includes(" ")) q.phrases.push(words); else q.terms.push(words); continue; }
    let tok = m[3]; const neg = tok.startsWith("-") && tok.length > 1; if (neg) tok = tok.slice(1);
    const [field, value] = tok.includes(":") ? [tok.slice(0, tok.indexOf(":")).toLowerCase(), tok.slice(tok.indexOf(":") + 1).toLowerCase()] : ["", ""];
    if (!neg && value) {
      if (["kind", "type", "is"].includes(field)) { const k = value.replace(/s$/, "").replace(/^photo$|^picture$/, "image"); if ((KINDS as string[]).includes(k)) { q.kinds.push(k); continue; } }
      if (field === "ext") { q.exts.push(value.replace(/^\./, "")); continue; }
      if (field === "tag") { q.tags.push(value); continue; }
      if (field === "shelf" || field === "in") { q.shelves.push(value); continue; }
      if (field === "has" && ["ocr", "gps", "visual", "tags", "notes"].includes(value)) { q.has.push(value); continue; }
    }
    const words = tok.toLowerCase().split(/\W+/).filter(Boolean);
    if (neg) q.excluded.push(...words); else q.terms.push(...words);
  }
  return q;
}

export function searchFull(query: string, limit = 40, shelfId: number | null = null, kind: Kind | null = null): SearchResult {
  const q = parseSampleQuery(query);
  const text = [...q.terms, ...q.phrases].join(" ");
  const filtersOnly = !text && (q.kinds.length || q.exts.length || q.tags.length || q.has.length || q.shelves.length);
  let hits: Hit[] = filtersOnly
    ? cards.filter(c => shelfId === null || c.shelf_id === shelfId).sort((a, b) => b.modified - a.modified).map(c => ({ card_id: c.id, chunk_id: 0, title: c.title, path: c.path, ext: c.ext, kind: c.kind, snippet: c.excerpt, score: 1, shelf_id: c.shelf_id, shelf_name: shelfName(c.shelf_id), channels: ["filter"], more_passages: 0 }))
    : search(text, 200, shelfId, kind);
  hits = hits.filter(h => {
    const c = cards.find(x => x.id === h.card_id); if (!c) return false;
    const meta = JSON.parse(c.meta || "{}");
    const hay = `${c.title} ${c.excerpt}`.toLowerCase();
    if (kind && c.kind !== kind) return false;
    if (q.kinds.length && !q.kinds.includes(c.kind)) return false;
    if (q.exts.length && !q.exts.includes(c.ext.toLowerCase())) return false;
    if (q.shelves.length && !q.shelves.some(s => shelfName(c.shelf_id).toLowerCase().startsWith(s))) return false;
    if (q.tags.some(t => !(sampleTags.get(c.id) ?? []).includes(t))) return false;
    if (q.excluded.some(x => hay.includes(x))) return false;
    if (q.phrases.some(p => !hay.includes(p))) return false;
    for (const h2 of q.has) {
      if (h2 === "ocr" && !meta.ocr) return false;
      if (h2 === "gps" && !meta.gps) return false;
      if (h2 === "visual" && !embedded.has(c.id)) return false;
      if (h2 === "tags" && !(sampleTags.get(c.id) ?? []).length) return false;
      if (h2 === "notes" && !sampleNotes.has(c.id)) return false;
    }
    return true;
  });
  return { hits: hits.slice(0, limit), query: q, relaxed: false, suggestion: !hits.length && /reciept/i.test(query) ? query.replace(/reciept/i, "receipt") : null };
}

export function cardExtras(id: number) {
  return { tags: sampleTags.get(id) ?? [], note: sampleNotes.get(id) ?? null, collections: [...sampleMembers].filter(([, ids]) => ids.includes(id)).map(([c]) => c) };
}
export function setTags(id: number, tags: string[]): string[] {
  const clean = [...new Set(tags.map(t => t.trim().replace(/^#/, "").toLowerCase().split(/\s+/).join("-")).filter(Boolean))].sort();
  sampleTags.set(id, clean); return clean;
}
export function setNote(id: number, note: string) { const n = note.trim(); if (n) sampleNotes.set(id, n); else sampleNotes.delete(id); }
export function allTags(): [string, number][] {
  const counts = new Map<string, number>();
  for (const tags of sampleTags.values()) for (const t of tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
function refreshCounts() {
  sampleCollections = sampleCollections.map(c => ({ ...c, cards: (sampleMembers.get(c.id) ?? []).length }));
  return [...sampleCollections].sort((a, b) => a.name.localeCompare(b.name));
}
export function collections() { return refreshCounts(); }
export function createCollection(name: string, query: string | null) {
  if (!name.trim()) throw new Error("a collection needs a name");
  sampleCollections.push({ id: nextCollection++, name: name.trim(), query: query?.trim() || null, cards: 0, created_at: now() });
  return refreshCounts();
}
export function renameCollection(id: number, name: string) { sampleCollections = sampleCollections.map(c => c.id === id ? { ...c, name: name.trim() } : c); return refreshCounts(); }
export function deleteCollection(id: number) { sampleCollections = sampleCollections.filter(c => c.id !== id); sampleMembers.delete(id); return refreshCounts(); }
export function addToCollection(id: number, cardId: number) { const m = sampleMembers.get(id) ?? []; if (!m.includes(cardId)) sampleMembers.set(id, [cardId, ...m]); }
export function removeFromCollection(id: number, cardId: number) { sampleMembers.set(id, (sampleMembers.get(id) ?? []).filter(x => x !== cardId)); }
export function collectionCards(id: number): Card[] { return (sampleMembers.get(id) ?? []).map(x => cards.find(c => c.id === x)).filter((c): c is Card => !!c); }
const DEFAULT_RULES: ShelfRules = { exclude: [], use_gitignore: true, watch: true, store_gps: true, round_gps: false, store_camera: true, max_file_mb: 0 };
export function shelfRules(id: number): ShelfRules { return sampleRules.get(id) ?? { ...DEFAULT_RULES }; }
export function setShelfRules(id: number, rules: ShelfRules): ShelfRules { sampleRules.set(id, rules); return rules; }

// ---- sample-mode Call, related, duplicates, timeline, places, settings --

import type { Answer } from "./generated/Answer";
import type { DuplicateGroup } from "./generated/DuplicateGroup";
import type { MonthBucket } from "./generated/MonthBucket";
import type { Place } from "./generated/Place";
import type { DayBucket } from "./generated/DayBucket";

const words = (t: string) => t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2);

export function ask(question: string): Answer {
  const q = words(question).filter(w => !["the", "and", "what", "how", "did", "does", "for", "with", "about"].includes(w));
  const hits = searchFull(q.join(" "), 6).hits.slice(0, 6);
  const sources = hits.map((h, i) => {
    const c = cards.find(x => x.id === h.card_id)!;
    return { n: i + 1, card_id: c.id, title: c.title, path: c.path, kind: c.kind, passage: c.excerpt };
  });
  const sentences = sources.flatMap(s => s.passage.split(/(?<=[.!?])\s+/).filter(t => t.length > 24).map(text => {
    const w = new Set(words(text));
    const score = q.filter(t => [...w].some(x => x.startsWith(t))).length / Math.max(1, q.length) + 0.1 / s.n;
    return { text, source: s.n, score };
  })).filter(s => s.score > 0.2).sort((a, b) => b.score - a.score).slice(0, 3);
  return { question, sentences, sources, generated: null, model: null };
}

export function related(id: number, limit = 8): Hit[] {
  const card = cards.find(c => c.id === id);
  if (!card) return [];
  const mine = new Set(words(`${card.title} ${card.excerpt}`));
  return cards.filter(c => c.id !== id).map(c => {
    const overlap = words(`${c.title} ${c.excerpt}`).filter(w => mine.has(w)).length + (c.shelf_id === card.shelf_id ? 0.5 : 0) + (c.kind === card.kind ? 0.5 : 0);
    return { c, overlap };
  }).filter(x => x.overlap >= 1.5).sort((a, b) => b.overlap - a.overlap).slice(0, limit).map(({ c, overlap }) => ({
    card_id: c.id, chunk_id: c.id, title: c.title, path: c.path, ext: c.ext, kind: c.kind, snippet: c.excerpt,
    score: overlap, shelf_id: c.shelf_id, shelf_name: shelfName(c.shelf_id), channels: ["lexical"], more_passages: 0,
  }));
}

export function duplicates(): DuplicateGroup[] {
  const receipt = cards.filter(c => c.path.includes("print-shop-042"));
  return receipt.length > 1 ? [{ kind: "similar", cards: receipt, reclaimable: 0 }] : [];
}

const whenOf = (c: Card) => (JSON.parse(c.meta || "{}").taken_at as number | undefined) ?? c.modified;
const monthOf = (t: number) => new Date(t * 1000).toISOString().slice(0, 7);

export function timeline(shelfId: number | null = null): MonthBucket[] {
  const buckets = new Map<string, MonthBucket>();
  for (const c of cards.filter(c => shelfId === null || c.shelf_id === shelfId)) {
    const m = monthOf(whenOf(c));
    const b = buckets.get(m) ?? { month: m, cards: 0, photos: 0 };
    b.cards++; if (c.kind === "image") b.photos++;
    buckets.set(m, b);
  }
  return [...buckets.values()].sort((a, b) => b.month.localeCompare(a.month));
}

export function activityDays(days = 7, shelfId: number | null = null): DayBucket[] {
  const since = Date.now() / 1000 - days * 86400;
  const byDay = new Map<string, number>();
  for (const c of cards.filter(c => (shelfId === null || c.shelf_id === shelfId) && c.modified >= since)) {
    const d = new Date(c.modified * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    byDay.set(key, (byDay.get(key) ?? 0) + 1);
  }
  return [...byDay].map(([day, n]) => ({ day, cards: n })).sort((a, b) => b.day.localeCompare(a.day));
}

export function monthCards(month: string, shelfId: number | null = null): Card[] {
  return cards.filter(c => (shelfId === null || c.shelf_id === shelfId) && monthOf(whenOf(c)) === month)
    .sort((a, b) => whenOf(b) - whenOf(a)).map(c => detail(c.id)!.card);
}

export function places(shelfId: number | null = null): Place[] {
  return cards.filter(c => shelfId === null || c.shelf_id === shelfId).flatMap(c => {
    const m = JSON.parse(c.meta || "{}");
    return m.gps ? [{ card_id: c.id, title: c.title, path: c.path, lat: m.gps.lat, lon: m.gps.lon, taken_at: m.taken_at ?? null }] : [];
  });
}

export type SampleSettings = { tesseract_languages: string; index_threads: number; llm_enabled: boolean; llm_endpoint: string; llm_model: string };
const sampleSettings: SampleSettings = { tesseract_languages: "eng", index_threads: 0, llm_enabled: false, llm_endpoint: "http://127.0.0.1:11434", llm_model: "llama3.2" };
export function getSettings(): SampleSettings { return { ...sampleSettings }; }
export function setSetting(key: string, value: string): SampleSettings {
  const fields: Record<string, keyof SampleSettings> = { "ocr.tesseract_languages": "tesseract_languages", "index.threads": "index_threads", "llm.enabled": "llm_enabled", "llm.endpoint": "llm_endpoint", "llm.model": "llm_model" };
  const field = fields[key];
  if (!field) throw new Error(`unknown setting ${key}`);
  if (key === "llm.endpoint" && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(value)) throw new Error("the model endpoint must be on this computer (localhost)");
  (sampleSettings as Record<string, unknown>)[field] = field === "index_threads" ? Number(value) : field === "llm_enabled" ? value === "true" : value;
  return getSettings();
}

export function forgetCard(id: number) {
  const i = cards.findIndex(c => c.id === id);
  if (i >= 0) { embedded.delete(id); cards.splice(i, 1); }
}

export function onThisDay(limit = 12, today = new Date()): Card[] {
  const md = (d: Date) => `${d.getMonth()}-${d.getDate()}`;
  return cards
    .map(c => ({ c, d: new Date(whenOf(c) * 1000) }))
    .filter(({ d }) => md(d) === md(today) && d.getFullYear() < today.getFullYear())
    .sort((a, b) => b.d.getTime() - a.d.getTime())
    .slice(0, limit)
    .map(({ c }) => detail(c.id)!.card);
}

/** The preview has one sample PDF; every sample PDF card shows its first page. */
export function pdfFor(_path: string): string {
  return "/demo/sample.pdf";
}
