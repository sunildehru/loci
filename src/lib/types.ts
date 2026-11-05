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
  ocr_engine: string | null;
  visual: number;
}

export interface ModelStatus {
  paddle: boolean;
  visual: boolean;
  ocr_engine: string | null;
  engines: string[];
  paddle_bytes: number;
  visual_bytes: number;
  embedded_images: number;
}

export interface DownloadProgress {
  file: string;
  file_index: number;
  file_count: number;
  done: number;
  total: number;
}

export interface VisualProgress {
  done: number;
  total: number;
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
  embedded: number;
  errors: string[];
  duration_ms: number;
  cancelled: boolean;
}

export interface Meta {
  width?: number;
  height?: number;
  pages?: number;
  ocr?: boolean;
  ocr_engine?: string;
  scanned?: boolean;
  entries?: number;
  author?: string;
  camera?: string;
  lens?: string;
  iso?: number;
  exposure?: string;
  aperture?: string;
  focal?: string;
  taken_at?: number;
  gps?: { lat: number; lon: number };
  visual?: boolean;
}

export const ENGINE_LABEL: Record<string, string> = {
  "apple-vision": "Apple Vision",
  "windows-media": "Windows OCR",
  paddleocr: "PaddleOCR",
  tesseract: "Tesseract",
};

export function parseMeta(card: Pick<Card, "meta">): Meta {
  try {
    const v = JSON.parse(card.meta || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Meta = {};
    for (const key of ["width", "height", "pages", "entries", "iso", "taken_at"] as const)
      if (typeof v[key] === "number" && Number.isFinite(v[key])) out[key] = v[key];
    for (const key of ["camera", "lens", "exposure", "aperture", "focal", "author", "ocr_engine"] as const)
      if (typeof v[key] === "string") out[key] = v[key];
    for (const key of ["ocr", "scanned", "visual"] as const) if (typeof v[key] === "boolean") out[key] = v[key];
    if (typeof v.gps?.lat === "number" && typeof v.gps?.lon === "number" && Math.abs(v.gps.lat) <= 90 && Math.abs(v.gps.lon) <= 180) out.gps = {lat:v.gps.lat, lon:v.gps.lon};
    return out;
  } catch {
    return {};
  }
}
