import { describe, expect, it } from "vitest";
import { composition, lastTwelveMonths, spinesFor } from "./dashboard";

describe("front page figures", () => {
  it("lays out the last twelve months, oldest first, filling gaps", () => {
    const months = lastTwelveMonths([{ month: "2026-12", cards: 4, photos: 1 }, { month: "2026-03", cards: 2, photos: 0 }], new Date(2026, 11, 7));
    expect(months).toHaveLength(12);
    expect(months[0].month).toBe("2026-01");
    expect(months[11]).toEqual({ month: "2026-12", cards: 4, photos: 1 });
    expect(months[2]).toEqual({ month: "2026-03", cards: 2, photos: 0 });
    expect(months[5].cards).toBe(0);
  });
  it("crosses the year boundary", () => {
    const months = lastTwelveMonths([], new Date(2026, 1, 3));
    expect(months[0].month).toBe("2025-03");
    expect(months[11].month).toBe("2026-02");
  });
  it("draws a shelf's spines the same way every time, one per file up to a limit", () => {
    expect(spinesFor(3, 7)).toEqual(spinesFor(3, 7));
    expect(spinesFor(3, 7)).toHaveLength(7);
    expect(spinesFor(3, 500)).toHaveLength(28);
    expect(spinesFor(3, 0)).toHaveLength(1);
    expect(spinesFor(3, 7)).not.toEqual(spinesFor(4, 7));
    for (const s of spinesFor(9, 28)) {
      expect(s.height).toBeGreaterThanOrEqual(62);
      expect(s.height).toBeLessThanOrEqual(96);
    }
  });
  it("orders the composition by size and gives shares", () => {
    const c = composition({ doc: 8, image: 7, pdf: 3, media: 0 });
    expect(c.map(x => x.kind)).toEqual(["doc", "image", "pdf"]);
    expect(c[0].share).toBeCloseTo(8 / 18);
    expect(composition({})).toEqual([]);
  });
});
