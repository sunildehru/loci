// A sample library used by the browser preview. In the desktop build every
// call below goes to the Rust engine instead.
import type {
  Card,
  CardDetail,
  Hit,
  IndexReport,
  LibraryState,
  Progress,
  Shelf,
  Stats,
} from "./types";

const now = () => Math.floor(Date.now() / 1000);
const H = 3600;
const D = 86400;

type Seed = Omit<Card, "id" | "shelf_id" | "modified"> & { shelf: number; age: number };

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
    meta: '{"width":1200,"height":800,"ocr":true}',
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
      "WalkDir walks each shelf, skipping hidden folders and build artifacts. Every file becomes a card; images are OCR'd when tesseract is available, binaries are scanned for printable runs.",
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
      "A library for your memory. Every file on this machine, searchable in milliseconds. No account. No network client in the build. Private by architecture, not by promise.",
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
    title: "Receipt — the print shop",
    path: "/Users/sunildehru/Pictures/receipts/print-shop-042.jpg",
    ext: "jpg",
    kind: "image",
    meta: '{"width":1200,"height":800,"ocr":true}',
    size: 235_431,
    excerpt: "TOTAL 42.00 · 24 sheets · risograph · collected 14:20",
    age: 5 * D,
  },
  {
    shelf: 4,
    title: "Book cover — The Memory Palace",
    path: "/Users/sunildehru/Pictures/library/memory-palace.jpg",
    ext: "jpg",
    kind: "image",
    meta: '{"width":1200,"height":800,"ocr":true}',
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
    meta: '{"width":1200,"height":800,"ocr":false}',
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
    meta: '{"width":1200,"height":800,"ocr":true}',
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
    meta: '{"width":1200,"height":800,"ocr":false}',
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

export function stats(): Stats {
  const sample: Record<string, number> = {};
  for (const c of cards) sample[c.kind] = (sample[c.kind] ?? 0) + 1;
  // Scale the sample's proportions up to the full library so numbers agree.
  const total = 490;
  const by_kind: Record<string, number> = {};
  const keys = Object.keys(sample);
  let assigned = 0;
  keys.forEach((k, i) => {
    const n = i === keys.length - 1 ? total - assigned : Math.round((sample[k] / cards.length) * total);
    by_kind[k] = n;
    assigned += n;
  });
  return {
    shelves: shelves.length,
    cards: 490,
    chunks: 3182,
    bytes: 1_284_000_000,
    last_indexed: now() - 2 * H,
    by_kind,
    ocr: true,
  };
}

export function libraryState(): LibraryState {
  return { shelves, stats: stats(), recent: [...cards].sort((a, b) => b.modified - a.modified) };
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

export function search(query: string, limit = 40): Hit[] {
  const q = query.trim();
  if (!q) return [];
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits: Hit[] = [];
  for (const c of cards) {
    const title = c.title.toLowerCase();
    const body = c.excerpt.toLowerCase();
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
      score: score + Math.random() * 0.4,
      shelf_id: c.shelf_id,
      shelf_name: shelfName(c.shelf_id),
    });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

const demoImage = (path: string): string => {
  const p = path.toLowerCase();
  if (p.includes("whiteboard")) return "/demo/whiteboard.jpg";
  if (p.includes("receipt")) return "/demo/receipt.jpg";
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
  const passages = card.kind === "image" || card.kind === "media" ? 1 : Math.max(1, Math.ceil(card.size / 900));
  const filler =
    card.kind === "image"
      ? `${card.excerpt}\n\nRecognised with the system OCR engine. The original photo is untouched — this text lives only in the index.`
      : `${card.excerpt}\n\nThe index keeps this file as ${passages} passages, so a search returns the paragraph that matched rather than the whole document. Original files are never modified.`;
  return { card, body: filler, chunks: passages };
}

export function recent(limit = 40): Card[] {
  return [...cards].sort((a, b) => b.modified - a.modified).slice(0, limit);
}

/** Simulates a native index run so the progress UI can be reviewed in a browser. */
export function simulateIndex(
  shelfId: number,
  onProgress: (p: Progress) => void,
  done: (report: IndexReport) => void,
): () => void {
  const total = 86;
  let seen = 0;
  const timer = window.setInterval(() => {
    seen = Math.min(total, seen + 3 + Math.floor(Math.random() * 5));
    onProgress({
      seen,
      indexed: seen,
      skipped: 0,
      current: shelves.find((s) => s.id === shelfId)?.path + "/documents/file-" + seen + ".pdf",
    });
    if (seen >= total) {
      window.clearInterval(timer);
      window.setTimeout(() => {
        onProgress({ seen: total, indexed: total, skipped: 0, current: "" });
        done({
          shelf_id: shelfId,
          indexed: total,
          updated: 0,
          skipped: 0,
          removed: 0,
          by_kind: { doc: 20, pdf: 12, image: 30, code: 8, sheet: 6, slide: 4, media: 6 },
          errors: [],
          duration_ms: 1840,
          cancelled: false,
        });
      }, 250);
    }
  }, 90);
  return () => window.clearInterval(timer);
}
