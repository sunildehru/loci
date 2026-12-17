// Each shelf is bound in its own cloth, like volumes on a real shelf. The
// colour follows the shelf id, so a shelf keeps it across sessions and
// appears the same in the sidebar, its chapter card and every call number.
// Mid-tone cloths, chosen to read on both the day paper and the night room.

export const CLOTHS = [
  "#8c3b32", // oxblood
  "#3f6b4f", // forest
  "#34507a", // navy
  "#a77a2e", // ochre
  "#6b4775", // plum
  "#4d6670", // slate
  "#2f7275", // teal
  "#7a5a3c", // umber
] as const;

export function clothFor(shelfId: number): string {
  const i = ((shelfId % CLOTHS.length) + CLOTHS.length) % CLOTHS.length;
  return CLOTHS[i];
}

/** A catalogue mark for a card: the shelf's initial, the kind, the card number ("R·DOC 12"). */
export function callNumber(shelfName: string, kind: string, cardId: number): string {
  const initial = [...shelfName.trim()][0]?.toLocaleUpperCase();
  const kindMark = kind.slice(0, 3).toUpperCase();
  return `${initial ? `${initial}·` : ""}${kindMark} ${cardId}`;
}
