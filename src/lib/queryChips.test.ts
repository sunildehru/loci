import { describe as group, expect, it } from "vitest";
import { describe, removeChip } from "./queryChips";
import { parseSampleQuery } from "./mock";
import { setLocale } from "./i18n";

group("query chips", () => {
  it("names filters, phrases and exclusions in plain words", () => {
    const q = parseSampleQuery('"solar battery" -draft kind:pdf ext:md tag:tax has:gps');
    const labels = describe(q).map(c => c.label);
    expect(labels).toEqual(["PDFs", ".md files", "#tax", "has a location", "“solar battery”", "without draft"]);
  });
  it("removes exactly the dismissed token", () => {
    const raw = 'invoice "solar battery" -draft kind:pdf ext:md';
    const q = parseSampleQuery(raw);
    const chip = (k: string) => describe(q).find(c => c.key.startsWith(k))!;
    expect(removeChip(raw, chip("kind"))).toBe('invoice "solar battery" -draft ext:md');
    expect(removeChip(raw, chip("x:"))).toBe('invoice "solar battery" kind:pdf ext:md');
    expect(removeChip(raw, chip("p:"))).toBe("invoice -draft kind:pdf ext:md");
    expect(removeChip(raw, chip("ext"))).toBe('invoice "solar battery" -draft kind:pdf');
  });
  it("describes and clears a date range in one chip", () => {
    const q = { ...parseSampleQuery("rent"), after: 1709251200, before: 1711929600 };
    const [when] = describe(q);
    expect(when.label).toMatch(/Mar 2024/);
    expect(removeChip("rent after:2024-03 before:2024-04", when)).toBe("rent");
  });
  it("speaks the interface language", () => {
    setLocale("es");
    try {
      const q = parseSampleQuery('"solar battery" -draft kind:pdf ext:md has:gps');
      expect(describe(q).map(c => c.label)).toEqual(["PDF", "archivos .md", "con ubicación", "“solar battery”", "sin draft"]);
    } finally {
      setLocale("en");
    }
  });
});
