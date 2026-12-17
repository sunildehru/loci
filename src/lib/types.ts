// Wire types come from the Rust structs (ts-rs, `cargo test --features ts`
// in crates/mnemoteca-core); CI fails if they drift. Only narrowing, such as
// `kind` as a union, and UI-only types are written by hand here.
import type { Card as RawCard } from "./generated/Card";
import type { CardDetail as RawCardDetail } from "./generated/CardDetail";
import type { Hit as RawHit } from "./generated/Hit";
export type { Shelf } from "./generated/Shelf";
export type { Stats } from "./generated/Stats";
export type { DownloadProgress } from "./generated/DownloadProgress";
export type { Progress } from "./generated/Progress";
export type { IndexReport } from "./generated/IndexReport";
import type { Shelf } from "./generated/Shelf";
import type { Stats } from "./generated/Stats";
import { t } from "./i18n";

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

export type Card = Omit<RawCard, "kind"> & { kind: Kind };
export type Hit = Omit<RawHit, "kind"> & { kind: Kind };
export type CardDetail = Omit<RawCardDetail, "card"> & { card: Card };

// Getters, so each lookup reads the active language.
export const KIND_LABEL: Record<Kind, string> = {
  get doc() { return t("kind.doc"); },
  get code() { return t("kind.code"); },
  get pdf() { return t("kind.pdf"); },
  get image() { return t("kind.image"); },
  get sheet() { return t("kind.sheet"); },
  get slide() { return t("kind.slide"); },
  get media() { return t("kind.media"); },
  get archive() { return t("kind.archive"); },
  get file() { return t("kind.file"); },
};

/** One file's kind, for a card ("Document"); KIND_LABEL is the plural, for filters. */
export const KIND_NAME: Record<Kind, string> = {
  get doc() { return t("kind.one.doc"); },
  get code() { return t("kind.one.code"); },
  get pdf() { return t("kind.one.pdf"); },
  get image() { return t("kind.one.image"); },
  get sheet() { return t("kind.one.sheet"); },
  get slide() { return t("kind.one.slide"); },
  get media() { return t("kind.one.media"); },
  get archive() { return t("kind.one.archive"); },
  get file() { return t("kind.one.file"); },
};

export interface ModelStatus {
  paddle: boolean;
  visual: boolean;
  ocr_engine: string | null;
  engines: string[];
  paddle_bytes: number;
  visual_bytes: number;
  embedded_images: number;
  text: boolean;
  text_bytes: number;
  text_vectors: number;
  chunks: number;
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
