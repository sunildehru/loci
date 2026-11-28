import { describe, expect, it } from "vitest";
import { es } from "./locales/es";
import { missingKeys, pickLocale, placeholderMismatches, t } from "./i18n";

describe("i18n", () => {
  it("fills placeholders and leaves unknown ones visible", () => {
    expect(t("storage.note", { passages: 12, shelves: 2 })).toBe("12 passages · 2 shelves");
    expect(t("shelves.empty")).toContain("{app}");
  });
  it("picks the closest supported locale, falling back to English", () => {
    expect(pickLocale(["pt-BR", "en"], ["en", "pt"])).toBe("pt");
    expect(pickLocale(["fr-CA"], ["en"])).toBe("en");
    expect(pickLocale([])).toBe("en");
  });
  it("reports untranslated keys", () => {
    expect(missingKeys({ "nav.library": "Biblioteca" })).toContain("nav.search");
    expect(missingKeys({ "nav.library": "Biblioteca" })).not.toContain("nav.library");
  });
  it("catches translations that drop or rename a placeholder", () => {
    expect(placeholderMismatches({ "otd.yearsAgo": "hace {n} años" })).toEqual([]);
    expect(placeholderMismatches({ "otd.yearsAgo": "hace {count} años" })).toEqual(["otd.yearsAgo"]);
    expect(placeholderMismatches({ "storage.note": "{shelves} estantes" })).toEqual(["storage.note"]);
  });
  it("keeps the Spanish catalog's placeholders in step with English", () => {
    expect(placeholderMismatches(es)).toEqual([]);
    expect(missingKeys(es)).toEqual([]);
  });
});
