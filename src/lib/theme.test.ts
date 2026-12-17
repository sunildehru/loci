import { describe, expect, it } from "vitest";
import { cycle, readPref, resolve } from "./theme";

describe("theme preference", () => {
  it("follows the system until pinned", () => {
    expect(resolve("system", true)).toBe("night");
    expect(resolve("system", false)).toBe("light");
    expect(resolve("light", true)).toBe("light");
    expect(resolve("night", false)).toBe("night");
  });
  it("cycles system → night → light → system", () => {
    expect([cycle("system"), cycle("night"), cycle("light")]).toEqual(["night", "light", "system"]);
  });
  it("ignores unknown stored values", () => {
    expect(readPref({ getItem: () => "sepia" })).toBe("system");
    expect(readPref({ getItem: () => "night" })).toBe("night");
    expect(readPref(null)).toBe("system");
  });
});
