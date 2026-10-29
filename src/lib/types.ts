export interface Shelf {
  id: number;
  name: string;
  path: string;
  cards: number;
  indexed_at: number | null;
}

export interface Card {
  id: number;
  shelf_id: number;
  title: string;
  path: string;
  ext: string;
  size: number;
  modified: number;
  excerpt: string;
}

export interface CardDetail {
  card: Card;
  body: string;
  chunks: number;
}

export interface Hit {
  card_id: number;
  chunk_id: number;
  title: string;
  path: string;
  ext: string;
  snippet: string;
  score: number;
  shelf_id: number;
  shelf_name: string;
}

export interface Stats {
  shelves: number;
  cards: number;
  chunks: number;
  bytes: number;
  last_indexed: number | null;
}

export interface LibraryState {
  shelves: Shelf[];
  stats: Stats;
  recent: Card[];
}

export interface IndexProgress {
  seen: number;
  indexed: number;
  skipped: number;
  current: string;
}

export interface IndexOutcome {
  shelf_id: number;
  indexed: number;
  updated: number;
  skipped: number;
  removed: number;
  errors: string[];
  duration_ms: number;
  cancelled: boolean;
}
