import { describe, expect, it } from "vitest";
import { aspect, barScale, cluster, fillMonths, fitBounds, gridStep, project } from "./timelineLayout";

const place = (lat: number, lon: number, id = 1) => ({ card_id: id, title: "", path: "", lat, lon, taken_at: null });

describe("months", () => {
  it("fills gaps between the newest and oldest month, across a year boundary", () => {
    const filled = fillMonths([
      { month: "2025-02", cards: 3, photos: 1 },
      { month: "2024-11", cards: 1, photos: 0 },
    ]);
    expect(filled.map(b => b.month)).toEqual(["2025-02", "2025-01", "2024-12", "2024-11"]);
    expect(filled[1]).toEqual({ month: "2025-01", cards: 0, photos: 0 });
    expect(fillMonths([])).toEqual([]);
  });
  it("scales bars by square root with a visible minimum", () => {
    expect(barScale(0, 10)).toBe(0);
    expect(barScale(100, 100)).toBe(1);
    expect(barScale(25, 100)).toBeCloseTo(0.5);
    expect(barScale(1, 100000)).toBe(0.04);
  });
});

describe("places", () => {
  it("fits a padded extent with a minimum span", () => {
    const b = fitBounds([place(38.72, -9.14)]);
    expect(b.east - b.west).toBeGreaterThanOrEqual(2);
    expect(b.west).toBeLessThan(-9.14);
    expect(b.north).toBeGreaterThan(38.72);
    expect(fitBounds([]).west).toBe(-180);
  });
  it("projects the extent's corners to the frame's corners", () => {
    const b = { west: 0, east: 10, south: 0, north: 10 };
    expect(project(10, 0, b, 200, 100)).toEqual({ x: 0, y: 0 });
    expect(project(0, 10, b, 200, 100)).toEqual({ x: 200, y: 100 });
    expect(aspect({ west: 0, east: 40, south: -10, north: 10 })).toBeCloseTo(2);
    expect(aspect({ west: 0, east: 20, south: 50, north: 70 })).toBeCloseTo(0.5, 1);
  });
  it("clusters nearby photos and keeps distant ones apart", () => {
    const groups = cluster([place(38.71, -9.14, 1), place(38.72, -9.13, 2), place(12.97, 77.59, 3)], 0.5);
    expect(groups).toHaveLength(2);
    expect(groups[0].places.map(p => p.card_id)).toEqual([1, 2]);
  });
  it("picks a readable grid step", () => {
    expect(gridStep(3)).toBe(0.5);
    expect(gridStep(70)).toBe(10);
  });
});
