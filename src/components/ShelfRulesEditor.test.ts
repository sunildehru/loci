import { describe, expect, it } from "vitest";
import { parsePatterns } from "./ShelfRulesEditor";

describe("exclude patterns", () => {
  it("keeps one pattern per line and drops blanks and comments", () => {
    expect(parsePatterns("*.log\n\n  drafts/  \n# old exports\nbuild/**\n")).toEqual(["*.log", "drafts/", "build/**"]);
    expect(parsePatterns("")).toEqual([]);
  });
});
