export type Kind =
  | "doc"
  | "code"
  | "pdf"
  | "image"
  | "sheet"
  | "slide"
  | "media"
  | "archive"
  | "file";

export const KINDS: Kind[] = [
  "doc",
  "pdf",
  "image",
  "code",
  "sheet",
  "slide",
  "media",
  "archive",
  "file",
];

export const KIND_LABEL: Record<Kind, string> = {
  doc: "Documents",
  code: "Code",
  pdf: "PDFs",
  image: "Images",
  sheet: "Spreadsheets",
  slide: "Slides",
  media: "Media",
  archive: "Archives",
  file: "Other files",
};

export interface Card {
  id: number;
  shelf_id: number;
  title: string;
  path: string;
  ext: string;
  kind: Kind;
  meta: string;
  size: number;
  modified: number;
  excerpt: string;
}

export interface Hit {
  card_id: number;
  chunk_id: number;
  title: string;
  path: string;
  ext: string;
  kind: Kind;
  snippet: string;
  score: number;
  shelf_id: number;
  shelf_name: string;
}

export interface Shelf {
  id: number;
  name: string;
  path: string;
  cards: number;
  indexed_at: number | null;
}

export interface Stats {
  shelves: number;
  cards: number;
  chunks: number;
  bytes: number;
  last_indexed: number | null;
  by_kind: Record<string, number>;
  ocr: boolean;
}

export interface LibraryState {
  shelves: Shelf[];
  stats: Stats;
  recent: Card[];
}

export interface CardDetail {
  card: Card;
  body: string;
  chunks: number;
}

export interface Progress {
  seen: number;
  indexed: number;
  skipped: number;
  current: string;
}

export interface IndexReport {
  shelf_id: number;
  indexed: number;
  updated: number;
  skipped: number;
  removed: number;
  by_kind: Record<string, number>;
  errors: string[];
  duration_ms: number;
  cancelled: boolean;
}

export interface Meta {
  width?: number;
  height?: number;
  pages?: number;
  ocr?: boolean;
  scanned?: boolean;
  entries?: number;
  author?: string;
}

export function parseMeta(card: Pick<Card, "meta">): Meta {
  try {
    return JSON.parse(card.meta || "{}") as Meta;
  } catch {
    return {};
  }
}

export type IndexProgress = Progress;
