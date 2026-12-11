// How the search box understood a query, as removable chips. Pure, so the
// wording and the removal rules are unit-tested.
import type { Query } from "./generated/Query";
import { bytes } from "./format";
import { KIND_LABEL, type Kind } from "./types";
import { locale, t } from "./i18n";

export type Chip = { key: string; label: string; tone: "filter" | "phrase" | "exclude"; remove: RegExp };

const month = (t: number, end = false) => {
  const d = new Date((end ? t - 1 : t) * 1000);
  return d.toLocaleDateString(locale(), { month: "short", year: "numeric", timeZone: "UTC" });
};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const field = (names: string, value = "\\S+") => new RegExp(`(^|\\s)(?:${names}):${value}(?=\\s|$)`, "i");

// Getters, so each lookup reads the active language.
const HAS_LABEL: Record<string, string> = {
  get ocr() { return t("chip.has.ocr"); },
  get gps() { return t("chip.has.gps"); },
  get visual() { return t("chip.has.visual"); },
  get tags() { return t("chip.has.tags"); },
  get notes() { return t("chip.has.notes"); },
};

export function describe(q: Query): Chip[] {
  const chips: Chip[] = [];
  for (const k of q.kinds) chips.push({ key: `kind:${k}`, label: KIND_LABEL[k as Kind] ?? k, tone: "filter", remove: field("kind|type|is") });
  for (const e of q.exts) chips.push({ key: `ext:${e}`, label: t("chip.ext", { ext: e }), tone: "filter", remove: field("ext", `\\.?${esc(e)}`) });
  for (const s of q.shelves) chips.push({ key: `shelf:${s}`, label: t("chip.shelf", { shelf: s }), tone: "filter", remove: field("shelf|in", esc(s)) });
  for (const t of q.tags) chips.push({ key: `tag:${t}`, label: `#${t}`, tone: "filter", remove: field("tag|tagged", esc(t)) });
  for (const h of q.has) chips.push({ key: `has:${h}`, label: HAS_LABEL[h] ?? t("chip.has", { what: h }), tone: "filter", remove: field("has", esc(h)) });
  if (q.after !== null && q.before !== null) chips.push({ key: "when", label: `${month(q.after)} – ${month(q.before, true)}`, tone: "filter", remove: field("after|since|before|until|on|date|year") });
  else if (q.after !== null) chips.push({ key: "after", label: t("chip.since", { month: month(q.after) }), tone: "filter", remove: field("after|since") });
  else if (q.before !== null) chips.push({ key: "before", label: t("chip.before", { month: month(q.before) }), tone: "filter", remove: field("before|until") });
  if (q.min_size !== null) chips.push({ key: "min", label: t("chip.over", { size: bytes(q.min_size) }), tone: "filter", remove: field("size", ">?\\S+") });
  if (q.max_size !== null) chips.push({ key: "max", label: t("chip.under", { size: bytes(q.max_size) }), tone: "filter", remove: field("size", "<\\S+") });
  for (const p of q.phrases) {
    const words = p.split(" ").map(esc).join("[^\\w\"]+");
    chips.push({ key: `p:${p}`, label: `“${p}”`, tone: "phrase", remove: new RegExp(`(^|\\s)"${words}"(?=\\s|$)`, "i") });
  }
  for (const x of q.excluded) chips.push({ key: `x:${x}`, label: t("chip.without", { word: x }), tone: "exclude", remove: new RegExp(`(^|\\s)-("${esc(x)}"|${esc(x)})(?=\\s|$)`, "i") });
  return chips;
}

/** The raw query with one chip's syntax taken out, whitespace tidied. */
export function removeChip(raw: string, chip: Chip): string {
  let out = raw;
  if (chip.key === "when") {
    // A range can come from after:+before: or one on:/year: token; clear all.
    let prev: string;
    do { prev = out; out = out.replace(chip.remove, " "); } while (out !== prev);
  } else {
    out = out.replace(chip.remove, " ");
  }
  return out.replace(/\s+/g, " ").trim();
}

export const CHANNEL_LABEL: Record<string, string> = {
  get semantic() { return t("channel.semantic"); },
  get visual() { return t("channel.visual"); },
  get filter() { return t("channel.filter"); },
};
