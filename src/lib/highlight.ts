// Mark the searched words in a card's text, the way the index matched them:
// case- and accent-insensitive, from the start of a word ("receipt" marks
// "receipts", not "nonreceipt"). Pure, so the matching rules are unit-tested.

export type Part = { text: string; hit: boolean };

const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/**
 * Fold one character at a time, keeping where each folded unit came from.
 * Folding can change length (NFD splits Hangul syllables, for one), so the
 * map is per unit rather than assuming the strings line up.
 */
function foldWithMap(text: string): { folded: string; from: number[] } {
  let folded = "";
  const from: number[] = [];
  let i = 0;
  for (const ch of text) {
    const f = ch.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    for (let k = 0; k < f.length; k++) from.push(i);
    folded += f;
    i += ch.length;
  }
  from.push(text.length);
  return { folded, from };
}

export function fold(s: string): string {
  return foldWithMap(s).folded;
}

/** Split text into plain and matched parts. Phrases match as a whole; words extend to the end of the word they start. */
export function highlight(text: string, needles: readonly string[]): Part[] {
  const wanted = [...new Set(needles.map(n => fold(n.trim())).filter(n => n.length > 0))]
    // Longer first, so a phrase wins over one of its words at the same place.
    .sort((a, b) => b.length - a.length);
  if (!text || wanted.length === 0) return text ? [{ text, hit: false }] : [];

  const { folded, from } = foldWithMap(text);
  const ranges: [number, number][] = [];
  let at = 0;
  while (at < folded.length) {
    let matched = 0;
    if (!isWordChar(folded[at - 1])) {
      for (const n of wanted) {
        if (folded.startsWith(n, at)) {
          let end = at + n.length;
          while (isWordChar(folded[end]) && isWordChar(folded[end - 1])) end++;
          matched = end - at;
          break;
        }
      }
    }
    if (matched) {
      ranges.push([from[at], from[at + matched]]);
      at += matched;
    } else {
      at++;
    }
  }

  const parts: Part[] = [];
  let last = 0;
  for (const [start, end] of ranges) {
    if (start > last) parts.push({ text: text.slice(last, start), hit: false });
    parts.push({ text: text.slice(start, end), hit: true });
    last = end;
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false });
  return parts;
}
