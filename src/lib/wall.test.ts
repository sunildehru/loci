import { describe, expect, it } from "vitest";
import { codeLines, faceFor, quotable, tableRows } from "./wall";

describe("library wall faces", () => {
  it("quotes a complete, readable sentence and skips fragments", () => {
    expect(quotable("Outage. A framework for predicting power outages from weather and grid telemetry. More."))
      .toBe("A framework for predicting power outages from weather and grid telemetry.");
    expect(quotable("Short one. Tiny.")).toBeNull();
    expect(quotable("no ending punctuation here at all for this one")).toBeNull();
  });
  it("keeps code short and drops licence headers", () => {
    expect(codeLines("// SPDX-License-Identifier: MIT\npub fn walk() {\n\tok()\n}\n\n")).toEqual(["pub fn walk() {", "  ok()", "}"]);
    expect(codeLines("x".repeat(80))[0]).toHaveLength(44);
  });
  it("reads a small table from delimited text", () => {
    expect(tableRows("variant,lift\nA,+2.1%\nB,+4.7%")).toEqual([["variant", "lift"], ["A", "+2.1%"], ["B", "+4.7%"]]);
  });
  it("chooses how each kind of file is shown", () => {
    expect(faceFor({ kind: "image", ext: "jpg", excerpt: "" }).kind).toBe("photo");
    expect(faceFor({ kind: "code", ext: "rs", excerpt: "pub fn a() {\n}\n" }).kind).toBe("code");
    expect(faceFor({ kind: "sheet", ext: "csv", excerpt: "a,b\n1,2" }).kind).toBe("table");
    expect(faceFor({ kind: "doc", ext: "md", excerpt: "Yates on memory palaces: places as the scaffolding of recall." }))
      .toEqual({ kind: "quote", text: "Yates on memory palaces: places as the scaffolding of recall." });
    expect(faceFor({ kind: "pdf", ext: "pdf", excerpt: "The transformer replaces recurrence." }).kind).toBe("doc");
    // Code without enough lines falls back to a document face.
    expect(faceFor({ kind: "code", ext: "rs", excerpt: "x" }).kind).toBe("doc");
  });
});
