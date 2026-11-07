import { describe, expect, it } from "vitest";
import { detail, imageFor, libraryState, search, stats } from "./mock";
import { parseMeta } from "./types";

describe("sample library", () => {
  it("is internally consistent", () => {
    const state = libraryState();
    expect(state.shelves.length).toBeGreaterThan(0);
    const summed = Object.values(state.stats.by_kind).reduce((a, b) => a + b, 0);
    expect(summed).toBe(state.stats.cards);
  });

  it("uses genuine counts for the explorable sample", () => {
    const s = stats();
    expect(s.by_kind.image).toBe(libraryState().recent.filter(c => c.kind === "image").length);
    expect(Object.values(s.by_kind).reduce((a, b) => a + b, 0)).toBe(libraryState().recent.length);
  });
});

describe("search", () => {
  it("finds files by body text and marks the match", () => {
    const hits = search("battery");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].snippet).toContain("«");
    expect(hits[0].title.toLowerCase()).toContain("outage");
  });

  it("finds images by OCR text", () => {
    const hits = search("whiteboard");
    expect(hits.some((h) => h.kind === "image")).toBe(true);
  });

  it("matches on file paths too", () => {
    const hits = search("facechain");
    expect(hits.length).toBeGreaterThan(0);
  });

  it("returns nothing for nonsense", () => {
    expect(search("zzzqqq")).toHaveLength(0);
    expect(search("   ")).toHaveLength(0);
  });

  it("is case-insensitive", () => {
    expect(search("SOLAR")).toHaveLength(search("solar").length);
  });
});

describe("details", () => {
  it("returns a card with body text", () => {
    const d = detail(1);
    expect(d).not.toBeNull();
    expect(d!.body.length).toBeGreaterThan(40);
  });

  it("treats a photo as one passage", () => {
    const photo = libraryState().recent.find((c) => c.kind === "image")!;
    expect(detail(photo.id)!.chunks).toBe(1);
  });

  it("returns null for unknown ids", () => {
    expect(detail(99999)).toBeNull();
  });
});

describe("images", () => {
  it("maps demo photos by name", () => {
    expect(imageFor("/Users/sunildehru/Pictures/receipts/print-shop-042.jpg")).toBe("/demo/receipt.jpg");
    expect(imageFor("/Users/sunildehru/Pictures/whatever.jpg")).toBe("/demo/diagram.jpg");
  });
});

describe("metadata", () => {
  it("parses valid JSON and survives corrupt rows", () => {
    expect(parseMeta({ meta: '{"width":1200,"ocr":true}' }).width).toBe(1200);
    expect(parseMeta({ meta: "not json" })).toEqual({});
    expect(parseMeta({ meta: "null" })).toEqual({});
    expect(parseMeta({ meta: '{"gps":{"lat":"12","lon":200},"camera":{"a":3}}' })).toEqual({});
  });
});

describe('recognition and scopes', () => {
  it('matches a nonlexical image concept and keeps the visual provenance', () => {
    const [hit] = search('skyline'); expect(hit.kind).toBe('image'); expect(hit.snippet).toContain('Visually similar');
    expect(search('skyline', 1, null, 'pdf')).toHaveLength(0);
    expect(search('skyline', 1, 1, 'image')).toHaveLength(0);
  });
  it('matches camera text independently of the visual model', () => {
    expect(search('Fujifilm', 1, 4, 'image')[0]?.title).toContain('Receipt');
  });
});
