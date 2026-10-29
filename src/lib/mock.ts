import type { Card, CardDetail, Hit, LibraryState, Shelf } from "./types";

const now = Math.floor(Date.now() / 1000);

const shelfA: Shelf = {
  id: 1,
  name: "Research",
  path: "~/Documents/research",
  cards: 128,
  indexed_at: now - 3600,
};

const shelfB: Shelf = {
  id: 2,
  name: "Notes",
  path: "~/Notes",
  cards: 64,
  indexed_at: now - 7200,
};

const shelfC: Shelf = {
  id: 3,
  name: "Code",
  path: "~/work/mnemoteca",
  cards: 212,
  indexed_at: now - 600,
};

interface Sample {
  card: Card;
  body: string;
  shelf: Shelf;
}

const samples: Sample[] = [
  {
    shelf: shelfA,
    card: {
      id: 1,
      shelf_id: 1,
      title: "Load-shedding aware scheduling for home batteries",
      path: "~/Documents/research/2024/outage-scheduling.pdf",
      ext: "pdf",
      size: 482113,
      modified: now - 86400 * 3,
      excerpt:
        "We model feeder-level outages as a non-homogeneous Poisson process and schedule battery charge windows against day-ahead solar forecasts…",
    },
    body:
      "We model feeder-level outages as a non-homogeneous Poisson process and schedule battery charge windows against day-ahead solar forecasts. Across 14 months of data from 42 feeders in Maharashtra, the scheduler reduced unmet load by 38% relative to a fixed evening-charge policy, at a 9% increase in grid import. Figure 2 shows the outage intensity by hour.",
  },
  {
    shelf: shelfB,
    card: {
      id: 2,
      shelf_id: 2,
      title: "Read this again before the demo",
      path: "~/Notes/2026/aug-demo-checklist.md",
      ext: "md",
      size: 2104,
      modified: now - 86400 * 9,
      excerpt:
        "The thing that convinced them last time was the latency number, not the accuracy number. Lead with 40ms.",
    },
    body:
      "The thing that convinced them last time was the latency number, not the accuracy number. Lead with 40ms. Do not open with the architecture diagram — they stop listening. Close with the privacy story: nothing leaves the machine.",
  },
  {
    shelf: shelfC,
    card: {
      id: 3,
      shelf_id: 3,
      title: "hybrid retrieval — bm25 plus sketch rerank",
      path: "~/work/mnemoteca/crates/mnemoteca-core/src/store.rs",
      ext: "rs",
      size: 14872,
      modified: now - 3600 * 5,
      excerpt:
        "// Hybrid retrieval: FTS5 BM25 for candidates, then a vector-sketch cosine blended in, then de-duplicated per card.",
    },
    body:
      "// Hybrid retrieval: FTS5 BM25 for candidates, then a vector-sketch cosine\n// blended in, then de-duplicated per card. Results carry the best snippet\n// from their highest-scoring chunk.",
  },
  {
    shelf: shelfA,
    card: {
      id: 4,
      shelf_id: 1,
      title: "Attention is all you need — reading notes",
      path: "~/Documents/research/papers/attention.pdf",
      ext: "pdf",
      size: 2211334,
      modified: now - 86400 * 30,
      excerpt:
        "Multi-head attention lets the model attend to information from different representation subspaces at different positions.",
    },
    body:
      "Multi-head attention lets the model attend to information from different representation subspaces at different positions. The residual connections around each sub-layer are what make depth trainable.",
  },
  {
    shelf: shelfB,
    card: {
      id: 5,
      shelf_id: 2,
      title: "Interview: the outage question",
      path: "~/Notes/interviews/2026-07-grid-ops.md",
      ext: "md",
      size: 5310,
      modified: now - 86400 * 21,
      excerpt:
        "The dispatcher said they plan outages by hand on a whiteboard. That is the whole product opportunity.",
    },
    body:
      "The dispatcher said they plan outages by hand on a whiteboard. That is the whole product opportunity. They do not trust forecasts below 90% confidence, so show uncertainty explicitly.",
  },
];

const state: LibraryState = {
  shelves: [shelfA, shelfB, shelfC],
  stats: {
    shelves: 3,
    cards: 404,
    chunks: 3182,
    bytes: 284_112_334,
    last_indexed: now - 600,
  },
  recent: samples.map((s) => s.card),
};

function score(text: string, q: string): number {
  const hay = text.toLowerCase();
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  let s = 0;
  for (const t of terms) {
    if (hay.includes(t)) s += 1;
    if (hay.includes(t.slice(0, Math.max(3, t.length - 1)))) s += 0.35;
  }
  return s;
}

function highlight(text: string, q: string): string {
  const terms = q.split(/\s+/).filter((t) => t.length > 2);
  let out = text;
  for (const t of terms) {
    out = out.replace(new RegExp(`(${t})`, "gi"), "«$1»");
  }
  return out;
}

export const mockApi = {
  async libraryState(): Promise<LibraryState> {
    return structuredClone(state);
  },
  async search(query: string): Promise<Hit[]> {
    const scored = samples
      .map((s) => ({
        sample: s,
        score: score(`${s.card.title} ${s.card.excerpt} ${s.body}`, query),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    return scored.map(({ sample, score: sc }) => ({
      card_id: sample.card.id,
      chunk_id: sample.card.id * 10,
      title: sample.card.title,
      path: sample.card.path,
      ext: sample.card.ext,
      snippet: highlight(sample.card.excerpt, query),
      score: sc,
      shelf_id: sample.shelf.id,
      shelf_name: sample.shelf.name,
    }));
  },
  async getCard(id: number): Promise<CardDetail | null> {
    const s = samples.find((x) => x.card.id === id);
    if (!s) return null;
    return { card: s.card, body: s.body, chunks: 4 };
  },
};
