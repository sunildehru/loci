// How each file is shown on the library wall: as what it is. Pure, so the
// choices are tested; the component only draws them.
import type { Card } from "./types";

export type Face =
  | { kind: "photo" }
  | { kind: "pdf"; lead: string }
  | { kind: "quote"; text: string }
  | { kind: "code"; lines: string[] }
  | { kind: "table"; rows: string[][]; columns: number }
  | { kind: "page"; lead: string };

const CODE_EXT = new Set(["rs", "ts", "tsx", "js", "jsx", "py", "go", "java", "c", "cpp", "h", "rb", "swift", "kt", "sh", "css", "sql", "json", "toml", "yaml", "yml"]);
const SHEET_EXT = new Set(["csv", "tsv", "xlsx", "xls", "ods"]);

/** Text without extraction markers such as "[page 1]" (scanned PDFs, OCR). */
export function cleanText(text: string): string {
  return text.replace(/\[page \d+\]\s*/gi, "").replace(/[«»]/g, "");
}

/** A sentence worth quoting: complete, readable, not a heading or a fragment. */
export function quotable(text: string): string | null {
  const clean = cleanText(text).replace(/\s+/g, " ").trim();
  const sentences = clean.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý"“(])/);
  for (const s of sentences) {
    const words = s.split(" ").length;
    if (words >= 6 && words <= 32 && /[.!?]["”)]?$/.test(s) && !/^#/.test(s)) return s;
  }
  return null;
}

/** The first few meaningful lines of code, kept short for a card. */
export function codeLines(text: string, max = 6): string[] {
  return text
    .split(/\r?\n/)
    .map(l => l.replace(/\t/g, "  ").replace(/\s+$/, ""))
    .filter(l => l.trim() && !/^\s*(\/\/|#|\/\*|\*)\s*(SPDX|Copyright|eslint)/i.test(l))
    .slice(0, max)
    .map(l => (l.length > 44 ? `${l.slice(0, 43)}…` : l));
}

const splitRow = (line: string) => line.split(line.includes("\t") ? "\t" : line.includes(";") && !line.includes(",") ? ";" : line.includes(",") ? "," : /\s{2,}|\s\|\s/).map(c => c.trim());

/**
 * A small table from delimited text: up to four rows of at most three columns,
 * plus how many columns the file really has. A file whose text is only its
 * header row still gives a one-row table of column names.
 */
export function tableRows(text: string): { rows: string[][]; columns: number } {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 4);
  const all = lines.map(splitRow).filter(r => r.length >= 2);
  const columns = all.reduce((n, r) => Math.max(n, r.length), 0);
  return { rows: all.map(r => r.slice(0, 3).map(c => (c.length > 18 ? `${c.slice(0, 17)}…` : c))), columns };
}

/** A readable title: delimited header rows and bare names fall back to the file's own name. */
export function displayTitle(card: Pick<Card, "title" | "path">): string {
  const t = card.title.trim();
  const looksLikeHeader = (t.match(/[,;\t]/g)?.length ?? 0) >= 2 && !/\s\w+\s/.test(t);
  if (!t || looksLikeHeader) {
    const name = card.path.split(/[\\/]/).pop() ?? t;
    return name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
  }
  return t;
}

/** "PDF", or "Document · DOCX": the extension only when it adds something. */
export function kindLabel(kindName: string, ext: string): string {
  const e = ext.toUpperCase();
  return !e || kindName.toUpperCase() === e || kindName.toUpperCase() === `${e}S` ? kindName : `${kindName} · ${e}`;
}

const lead = (text: string, max = 260) => {
  const s = cleanText(text).replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

export function faceFor(card: Pick<Card, "kind" | "ext" | "excerpt">): Face {
  const ext = card.ext.toLowerCase();
  const text = card.excerpt ?? "";
  if (card.kind === "image") return { kind: "photo" };
  if (card.kind === "pdf" || ext === "pdf") return { kind: "pdf", lead: lead(text) };
  if (card.kind === "code" || CODE_EXT.has(ext)) {
    const lines = codeLines(text);
    if (lines.length >= 2) return { kind: "code", lines };
  }
  if (card.kind === "sheet" || SHEET_EXT.has(ext)) {
    const table = tableRows(text);
    if (table.rows.length >= 1) return { kind: "table", ...table };
  }
  if (card.kind === "doc") {
    const q = quotable(text);
    if (q) return { kind: "quote", text: q };
  }
  return { kind: "page", lead: lead(text) };
}
