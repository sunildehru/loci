import { describe, expect, it } from "vitest";
import { isQuestion } from "./CommandPalette";

describe("palette phrase routing", () => {
  it("sends questions to Ask first", () => {
    for (const q of ["when is rent due", "How much was the roof?", "did Ana send the quote", "rent due?"]) expect(isQuestion(q), q).toBe(true);
  });
  it("keeps plain phrases with Search first", () => {
    for (const q of ["roof quote", "whatsapp export", "kind:pdf invoice", "dowel"]) expect(isQuestion(q), q).toBe(false);
  });
});
