import { afterEach, describe, expect, it } from "vitest";
import { hydrateLibraryStorage, libraryStorage, resetLibraryStorage } from "./libraryStorage";

afterEach(resetLibraryStorage);

function fakeBackend(stored: Record<string, string>, legacy: Record<string, string>) {
  const saves: [string, string][] = [];
  return {
    saves, legacy,
    backend: {
      load: async () => stored,
      save: async (k: string, v: string) => { saves.push([k, v]); stored[k] = v; },
      legacy: { getItem: (k: string) => legacy[k] ?? null, removeItem: (k: string) => { delete legacy[k]; } },
    },
  };
}

describe("library-backed interface state", () => {
  it("moves 0.3 webview values into the library once, then removes them", async () => {
    const f = fakeBackend({}, { "mnemoteca.saved-searches.v1": '[{"query":"tax","shelfId":null,"kind":null}]' });
    await hydrateLibraryStorage(f.backend);
    expect(f.saves).toEqual([["ui.saved_searches", '[{"query":"tax","shelfId":null,"kind":null}]']]);
    expect(f.legacy["mnemoteca.saved-searches.v1"]).toBeUndefined();
    expect(libraryStorage()!.getItem("mnemoteca.saved-searches.v1")).toContain("tax");
  });
  it("prefers the library over leftovers and writes through", async () => {
    const f = fakeBackend({ "ui.workflow_runs": "[1]" }, { "mnemoteca.workflows.runs.v1": "[0]" });
    await hydrateLibraryStorage(f.backend);
    expect(libraryStorage()!.getItem("mnemoteca.workflows.runs.v1")).toBe("[1]");
    libraryStorage()!.setItem("mnemoteca.workflows.runs.v1", "[2]");
    await Promise.resolve();
    expect(f.saves).toEqual([["ui.workflow_runs", "[2]"]]);
  });
});
