import { describe, expect, it } from "vitest";
import { stretch } from "./rubberBand";

describe("rubber band", () => {
  it("pulls down past the top and up past the bottom", () => {
    expect(stretch(0, -100)).toBeGreaterThan(0);
    expect(stretch(0, 100)).toBeLessThan(0);
  });
  it("resists more the further it is pulled, and never passes the limit", () => {
    const first = stretch(0, -100);
    const later = stretch(60, -100) - 60;
    expect(later).toBeLessThan(first);
    let s = 0;
    for (let i = 0; i < 200; i++) s = stretch(s, -500);
    expect(s).toBeLessThanOrEqual(90);
    expect(s).toBeGreaterThan(80);
  });
});
