import { describe, expect, it } from "vitest";
import { missingKeys, pickLocale, t } from "./i18n";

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
});
