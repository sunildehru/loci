import { describe, expect, it } from "vitest";
import { CLOTHS, callNumber, clothFor } from "./binding";

describe("bindings", () => {
  it("gives a shelf the same cloth every time, cycling through the palette", () => {
    expect(clothFor(3)).toBe(clothFor(3));
    expect(clothFor(1)).not.toBe(clothFor(2));
    expect(clothFor(CLOTHS.length + 1)).toBe(clothFor(1));
    expect(CLOTHS).toContain(clothFor(-5));
  });
  it("writes a call number from shelf, kind and card", () => {
    expect(callNumber("Research", "doc", 12)).toBe("R·DOC 12");
    expect(callNumber("  émile", "image", 7)).toBe("É·IMA 7");
    expect(callNumber("", "pdf", 1)).toBe("PDF 1");
  });
});
