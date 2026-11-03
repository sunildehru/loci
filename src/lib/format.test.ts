import { describe, expect, it } from "vitest";
import { basename, bytes, compact, dirname, homeShort, plural, relative } from "./format";

describe("bytes", () => {
  it("handles zero and small values", () => {
    expect(bytes(0)).toBe("0 B");
    expect(bytes(512)).toBe("512 B");
  });

  it("scales to sensible units", () => {
    expect(bytes(2048)).toBe("2.0 KB");
    expect(bytes(8 * 1024 * 1024)).toBe("8.0 MB");
    expect(bytes(3.5 * 1024 * 1024 * 1024)).toBe("3.5 GB");
  });
});

describe("relative", () => {
  const now = Math.floor(Date.now() / 1000);
  it("describes recent timestamps", () => {
    expect(relative(null)).toBe("never");
    expect(relative(now - 20)).toBe("just now");
    expect(relative(now - 60 * 5)).toBe("5m ago");
    expect(relative(now - 3600 * 3)).toBe("3h ago");
    expect(relative(now - 86400 * 2)).toBe("2d ago");
  });
});

describe("compact", () => {
  it("abbreviates thousands and millions", () => {
    expect(compact(490)).toBe("490");
    expect(compact(3182)).toBe("3.2k");
    expect(compact(2_400_000)).toBe("2.4M");
  });
});

describe("paths", () => {
  it("extracts names and directories across separators", () => {
    expect(basename("/Users/sunildehru/Notes/a.md")).toBe("a.md");
    expect(basename("C:\\Users\\sunildehru\\a.pdf")).toBe("a.pdf");
    expect(dirname("/Users/sunildehru/Notes/a.md")).toBe("/Users/sunildehru/Notes");
  });

  it("shortens home directories", () => {
    expect(homeShort("/Users/sunildehru/Research/x.md")).toBe("~/Research/x.md");
    expect(homeShort("/opt/data/x.md")).toBe("/opt/data/x.md");
  });
});

describe("plural", () => {
  it("switches on the count", () => {
    expect(plural(1, "file")).toBe("1 file");
    expect(plural(2, "file")).toBe("2 files");
  });
});
