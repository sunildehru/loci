import { describe, expect, it } from "vitest";
import { cleanTag } from "./Curation";
import { setTags } from "../lib/mock";

describe("tags", () => {
  it("normalise like the engine: no #, lowercase, dashes, 48 chars", () => {
    expect(cleanTag("  #Tax 2024 ")).toBe("tax-2024");
    expect(cleanTag("##Receipts")).toBe("receipts");
    expect(cleanTag("   ")).toBe("");
    expect(cleanTag("x".repeat(60))).toHaveLength(48);
  });
  it("sample storage deduplicates and sorts like the engine", () => {
    expect(setTags(1, ["b", "#A", "a"])).toEqual(["a", "b"]);
  });
});
