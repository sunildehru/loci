import { describe, expect, it } from "vitest";
import { turnDirection } from "./motion";

describe("page turns", () => {
  it("turn forward down the sidebar and back up it", () => {
    expect(turnDirection("library", "search")).toBe(1);
    expect(turnDirection("tidy", "ask")).toBe(-1);
    expect(turnDirection("ask", "settings")).toBe(1);
    expect(turnDirection("settings", "library")).toBe(-1);
  });
});
