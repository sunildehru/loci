import { describe, expect, it } from "vitest";
import { es } from "./locales/es";
import { LOCALE_KEY, missingKeys, pickLocale, placeholderMismatches, readLocalePref, resolveLocale, setLocale, setLocalePref, t, tn } from "./i18n";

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
  it("reads, resolves and applies a language preference", () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    expect(readLocalePref(storage)).toBe("system");
    data.set(LOCALE_KEY, "klingon");
    expect(readLocalePref(storage)).toBe("system");
    expect(resolveLocale("system", ["es-MX", "en"])).toBe("es");
    expect(resolveLocale("en", ["es-MX"])).toBe("en");

    setLocalePref("es", storage);
    expect(data.get(LOCALE_KEY)).toBe("es");
    expect(t("nav.library")).toBe("Biblioteca");
    expect(t("otd.yearsAgo", { n: 3 })).toBe("hace 3 años");
    setLocalePref("system", storage);
    expect(data.has(LOCALE_KEY)).toBe(false);
    setLocale("en");
    expect(t("nav.library")).toBe("Library");
  });
  it("counts with the right noun form", () => {
    expect(tn("count.files", 1)).toBe("1 file");
    expect(tn("count.files", 1200)).toBe("1,200 files");
    expect(tn("count.near", 2, { place: "38.72, -9.14" })).toBe("2 photographs near 38.72, -9.14");
    setLocale("es");
    expect(tn("count.photos", 1)).toBe("1 fotografía");
    expect(tn("count.files", 1200)).toBe("1200 archivos");
    setLocale("en");
  });
});
