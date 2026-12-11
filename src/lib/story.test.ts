import { describe, expect, it } from "vitest";
import { cameraDate, dailyMemory, initials, modifiedNewest, shelfShare } from "./story";
import type { Card } from "./types";

const card = (id: number, kind: Card["kind"] = "doc", meta = "{}"): Card => ({
  id, kind, meta, shelf_id: 1, title: `File ${id}`, path: `/files/${id}`, ext: "txt",
  size: 100, modified: id * 100, excerpt: "",
});

describe("dailyMemory", () => {
  const day = new Date(2026, 11, 4);
  it("prefers actual annotated photographs over newer documents", () => {
    const photo = card(1, "image", '{"camera":"Camera"}');
    expect(dailyMemory([card(8), photo], day)).toBe(photo);
  });
  it("is deterministic independently of recent API order", () => {
    const cards = [card(1, "image"), card(2, "image"), card(3, "image")];
    expect(dailyMemory(cards, day)?.id).toBe(dailyMemory([...cards].reverse(), day)?.id);
    expect(dailyMemory(cards, day)?.id).toBe(dailyMemory(cards, new Date(2026, 11, 4, 23))?.id);
  });
  it("chooses newest modified file when there are no photos", () => {
    expect(dailyMemory([card(8), card(2), card(9)], day)?.id).toBe(9);
    expect(dailyMemory([], day)).toBeNull();
  });
  it("does not let unannotated photos displace annotated photos", () => {
    const annotated = card(3, "image", '{"gps":{"lat":1,"lon":2}}');
    expect(dailyMemory([card(8, "image"), annotated], day)?.id).toBe(3);
  });
});

describe("modifiedNewest", () => {
  it("sorts by modified timestamps without mutating input", () => {
    const cards = [card(2), card(9), card(1)];
    expect(modifiedNewest(cards).map(c => c.id)).toEqual([9, 2, 1]);
    expect(cards.map(c => c.id)).toEqual([2, 9, 1]);
  });
});

describe("shelfShare", () => {
  it("reports real proportions including empty shelves", () => {
    expect(shelfShare(50, 200)).toBe(25);
    expect(shelfShare(0, 200)).toBe(0);
    expect(shelfShare(0, 0)).toBe(0);
    expect(shelfShare(500, 200)).toBe(100);
  });
});

describe("cameraDate", () => {
  it("preserves the camera wall-clock calendar date", () => {
    const midnight = Date.UTC(2026, 0, 2, 0, 15) / 1000;
    expect(cameraDate(midnight, "en-US")).toBe("Jan 2, 2026");
  });
});

import { looksLikeCopy } from "./story";

describe("copies are not the memory of the day", () => {
  it("recognises common copy names on every platform", () => {
    for (const p of ["/x/IMG_2041 (1).jpg", "C:\\Users\\me\\Downloads\\photo - Copy.png", "/x/scan copy 2.jpg", "/x/Copy of beach.jpg", "/x/bild-kopie.jpg"])
      expect(looksLikeCopy(p), p).toBe(true);
    // A folder called "copy" must not make its files look like copies.
    for (const p of ["/x/IMG_2041.jpg", "/x/copywriting-notes.png", "/x/(1) intro.jpg", "C:\\copy\\beach.jpg", "/copy (2)/beach.jpg"])
      expect(looksLikeCopy(p), p).toBe(false);
  });
});

describe("initials", () => {
  it("skips dashes and symbols, keeps letters and digits", () => {
    expect(initials("indexer.rs — the shelf walker")).toBe("IT");
    expect(initials("Q3 experiment results")).toBe("QE");
    expect(initials("“Quoted” title")).toBe("QT");
    expect(initials("émile zola")).toBe("ÉZ");
    expect(initials("— · —")).toBe("");
  });
});
