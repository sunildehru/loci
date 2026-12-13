// How each file is shown on the library wall: as what it is. Pure, so the
// choices are tested; the component only draws them.
import type { Card } from "./types";

export type Face =
  | { kind: "photo" }
  | { kind: "quote"; text: string }
  | { kind: "code"; lines: string[] }
  | { kind: "table"; rows: string[][] }
  | { kind: "doc"; label: string; lead: string };

const CODE_EXT = new Set(["rs", "ts", "tsx", "js", "jsx", "py", "go", "java", "c", "cpp", "h", "rb", "swift", "kt", "sh", "css", "sql", "json", "toml", "yaml", "yml"]);
const SHEET_EXT = new Set(["csv", "tsv", "xlsx", "xls", "ods"]);

/** A sentence worth quoting: complete, readable, not a heading or a fragment. */
export function quotable(text: string): string | null {
  const clean = text.replace(/[«»]/g, "").replace(/\s+/g, " ").trim();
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

/** A small table from delimited text: up to four rows and three columns. */
export function tableRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 4);
  const rows = lines.map(l => l.split(/\t|,|;|\s{2,}|\s\|\s/).map(c => c.trim()).filter(Boolean).slice(0, 3));
  return rows.filter(r => r.length >= 2);
}

export function faceFor(card: Pick<Card, "kind" | "ext" | "excerpt">): Face {
  const ext = card.ext.toLowerCase();
  const text = card.excerpt ?? "";
  if (card.kind === "image") return { kind: "photo" };
  if (card.kind === "code" || CODE_EXT.has(ext)) {
    const lines = codeLines(text);
    if (lines.length >= 2) return { kind: "code", lines };
  }
  if (card.kind === "sheet" || SHEET_EXT.has(ext)) {
    const rows = tableRows(text);
    if (rows.length >= 2) return { kind: "table", rows };
  }
  if (card.kind === "doc") {
    const q = quotable(text);
    if (q) return { kind: "quote", text: q };
  }
  const lead = text.replace(/\s+/g, " ").trim();
  return { kind: "doc", label: card.ext.toUpperCase(), lead: lead.length > 150 ? `${lead.slice(0, 149)}…` : lead };
}
