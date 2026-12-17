import { describe, expect, it } from "vitest";
import { cleanText, codeLines, displayTitle, faceFor, kindLabel, quotable, tableRows } from "./wall";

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
  it("reads a table, even from a header row alone, and counts its columns", () => {
    expect(tableRows("variant,lift\nA,+2.1%\nB,+4.7%")).toEqual({ rows: [["variant", "lift"], ["A", "+2.1%"], ["B", "+4.7%"]], columns: 2 });
    const header = tableRows("visit_id,visit_source_patient_id,patient_name,department,doctor");
    expect(header.columns).toBe(5);
    expect(header.rows).toEqual([["visit_id", "visit_source_pati…", "patient_name"]]);
  });
  it("titles a file by its name when the extracted title is a header row", () => {
    expect(displayTitle({ title: "visit_id,visit_source_patient_id,patient_name", path: "D:/data/hospital_visits.csv" })).toBe("hospital visits");
    expect(displayTitle({ title: "Q3 experiment results", path: "/x/q3.xlsx" })).toBe("Q3 experiment results");
  });
  it("does not repeat the kind as its extension, and drops page markers", () => {
    expect(kindLabel("PDF", "pdf")).toBe("PDF");
    expect(kindLabel("Spreadsheet", "csv")).toBe("Spreadsheet · CSV");
    expect(cleanText("[page 1] lit [page 2] more")).toBe("lit more");
  });
  it("chooses how each kind of file is shown", () => {
    expect(faceFor({ kind: "image", ext: "jpg", excerpt: "" }).kind).toBe("photo");
    expect(faceFor({ kind: "pdf", ext: "pdf", excerpt: "[page 1] lit" })).toEqual({ kind: "pdf", lead: "lit" });
    expect(faceFor({ kind: "code", ext: "rs", excerpt: "pub fn a() {\n}\n" }).kind).toBe("code");
    expect(faceFor({ kind: "sheet", ext: "csv", excerpt: "a,b,c" }).kind).toBe("table");
    expect(faceFor({ kind: "doc", ext: "md", excerpt: "Yates on memory palaces: places as the scaffolding of recall." }))
      .toEqual({ kind: "quote", text: "Yates on memory palaces: places as the scaffolding of recall." });
    expect(faceFor({ kind: "code", ext: "rs", excerpt: "x" }).kind).toBe("page");
    expect(faceFor({ kind: "slide", ext: "pptx", excerpt: "A library for your memory." }).kind).toBe("page");
  });
});
