import { describe, expect, it } from "vitest";
import type { Hit, IndexReport, LibraryState, ModelStatus } from "./types";
import { HISTORY_KEY, HISTORY_LIMIT, RECIPES, initialSteps, loadHistory, prerequisite, reportSummary, saveHistory, scopedFiles, stopSteps, transitionStep, type MetadataStorage, type RunMetadata } from "./workflows";

const library: LibraryState = {
  shelves: [{ id: 7, name: "Photos", path: "/photos", cards: 4, indexed_at: 1 }, { id: 9, name: "Empty", path: "/empty", cards: 0, indexed_at: null }],
  stats: { shelves: 2, cards: 4, chunks: 4, bytes: 10, last_indexed: 1, by_kind: { image: 4 }, ocr: false, ocr_engine: null, visual: 4 }, recent: [],
};
const models: ModelStatus = { paddle: false, visual: true, ocr_engine: null, engines: [], paddle_bytes: 0, visual_bytes: 150, embedded_images: 4, text: false, text_bytes: 0, text_vectors: 0, chunks: 4 };
const base = { recipe: "refresh" as const, state: library, shelfId: 7, query: "receipt", models, busy: false };
const run: RunMetadata = { id: "run-1", recipe: "find", shelfId: 7, shelfName: "Photos", startedAt: 1000, finishedAt: 2000, status: "completed", summary: "2 matching files", preview: true };
function memory(value: string | null = null): MetadataStorage {
  let saved = value;
  return { getItem: () => saved, setItem: (_key, v) => { saved = v; } };
}
function hit(card_id: number, shelf_id = 7, kind: Hit["kind"] = "image"): Hit {
  return { card_id, chunk_id: card_id, title: "Receipt", path: "/photos/receipt.jpg", ext: "jpg", kind, snippet: "Shop", score: 1, shelf_id, shelf_name: "Photos", channels: ["lexical"], more_passages: 0 };
}

describe("on-demand recipes", () => {
  it("provides three concrete, three-step recipes with no download step", () => {
    expect(RECIPES.map((r) => r.id)).toEqual(["refresh", "photos", "find"]);
    expect(RECIPES.every((r) => r.steps.length === 3)).toBe(true);
    expect(RECIPES.flatMap((r) => r.steps).some((s) => /^download/i.test(s.title))).toBe(false);
  });
  it("requires an explicit, existing shelf", () => {
    expect(prerequisite({ ...base, shelfId: null })).toContain("Choose a shelf");
    expect(prerequisite({ ...base, shelfId: 444 })).toContain("Choose a shelf");
    expect(prerequisite(base)).toBeNull();
  });
  it("blocks conflicting runs and unloaded libraries", () => {
    expect(prerequisite({ ...base, busy: true })).toContain("Another library operation");
    expect(prerequisite({ ...base, state: null })).toContain("load");
  });
  it("requires a phrase and indexed files for scoped search", () => {
    expect(prerequisite({ ...base, recipe: "find", query: "  " })).toContain("Enter a phrase");
    expect(prerequisite({ ...base, recipe: "find", shelfId: 9 })).toContain("Refresh");
    expect(prerequisite({ ...base, recipe: "find" })).toBeNull();
  });
  it("requires installed models but never blocks photos using global embedding counts", () => {
    expect(prerequisite({ ...base, recipe: "photos", models: null })).toContain("Check");
    expect(prerequisite({ ...base, recipe: "photos", models: { ...models, visual: false } })).toContain("Install it explicitly");
    expect(prerequisite({ ...base, recipe: "photos" })).toBeNull();
    expect(prerequisite({ ...base, recipe: "photos", models: { ...models, embedded_images: 999 } })).toBeNull();
  });
  it("does not use library-wide photo totals to reject a shelf run", () => {
    expect(prerequisite({ ...base, recipe: "photos", state: { ...library, stats: { ...library.stats, by_kind: {} } } })).toBeNull();
  });
});

describe("workflow step state machine", () => {
  it("starts each recipe with pending independent steps", () => {
    const a = initialSteps("refresh"), b = initialSteps("refresh");
    expect(a.map((s) => s.state)).toEqual(["pending", "pending", "pending"]);
    a[0].state = "running"; expect(b[0].state).toBe("pending");
  });
  it("enforces sequential starts and terminal states", () => {
    let steps = initialSteps("refresh");
    expect(() => transitionStep(steps, 1, "running")).toThrow("Invalid step transition");
    steps = transitionStep(steps, 0, "running");
    steps = transitionStep(steps, 0, "completed", "Verified");
    expect(steps[0].note).toBe("Verified");
    expect(() => transitionStep(steps, 0, "running")).toThrow();
    steps = transitionStep(steps, 1, "running");
    expect(steps[1].state).toBe("running");
    expect(() => transitionStep(steps, 99, "running")).toThrow("Unknown");
  });
  it("cancellation retains completed work and skips unperformed steps", () => {
    let steps = initialSteps("refresh");
    steps = transitionStep(steps, 0, "running"); steps = transitionStep(steps, 0, "completed"); steps = transitionStep(steps, 1, "running");
    const stopped = stopSteps(steps, "cancelled", "Engine confirmed");
    expect(stopped.map((s) => s.state)).toEqual(["completed", "cancelled", "skipped"]);
    expect(steps[1].state).toBe("running");
  });
  it("marks the actual failing step without pretending later work happened", () => {
    const steps = transitionStep(initialSteps("photos"), 0, "running");
    expect(stopSteps(steps, "failed", "Model missing").map((s) => s.state)).toEqual(["failed", "skipped", "skipped"]);
  });
});

describe("actual result processing", () => {
  it("deduplicates chunk results in engine order and never leaks other shelves", () => {
    expect(scopedFiles([hit(3), hit(3), hit(5, 9), hit(4)], 7, null).map((h) => h.card_id)).toEqual([3, 4]);
  });
  it("honors kind filtering as a defense against mixed results", () => {
    expect(scopedFiles([hit(1, 7, "pdf"), hit(2), hit(3, 9)], 7, "image").map((h) => h.card_id)).toEqual([2]);
    expect(scopedFiles([], 7, null)).toEqual([]);
  });
  it("reports real index counts and only the count of errors", () => {
    const report: IndexReport = { shelf_id: 7, indexed: 2, updated: 1, skipped: 3, removed: 4, moved: 0, by_kind: {}, embedded: 0, errors: ["secret/file.jpg: error"], duration_ms: 200, cancelled: false };
    expect(reportSummary(report)).toBe("2 new · 1 updated · 3 skipped · 4 removed · 1 errors");
    expect(reportSummary(report)).not.toContain("secret");
  });
});

describe("local metadata history", () => {
  it("round-trips metadata and caps recent runs", () => {
    const storage = memory();
    expect(saveHistory(storage, Array.from({ length: 20 }, (_, i) => ({ ...run, id: String(i) })))).toBeNull();
    expect(loadHistory(storage).runs).toHaveLength(HISTORY_LIMIT);
  });
  it("discards extra fields such as queries, paths, and result content on save", () => {
    const storage = memory();
    saveHistory(storage, [{ ...run, query: "private phrase", path: "/secret", results: [hit(2)] } as RunMetadata]);
    const raw = storage.getItem(HISTORY_KEY)!;
    expect(raw).not.toContain("private phrase"); expect(raw).not.toContain("/secret"); expect(raw).not.toContain("results");
  });
  it("marks incomplete prior runs interrupted, never resumed or completed", () => {
    const storage = memory(JSON.stringify([{ ...run, status: "running", finishedAt: null }]));
    expect(loadHistory(storage).runs[0].status).toBe("interrupted");
    expect(loadHistory(storage).runs[0].summary).toContain("could be confirmed");
  });
  it("gracefully tolerates unavailable, corrupt, and wrong-shaped storage", () => {
    expect(loadHistory(null).warning).toContain("session only");
    expect(loadHistory(memory("not json")).runs).toEqual([]);
    expect(loadHistory(memory("{}")).warning).toContain("could not be read");
    expect(loadHistory(memory(JSON.stringify([{ ...run, recipe: "schedule" }]))).runs).toEqual([]);
  });
  it("gracefully tolerates security and quota errors", () => {
    const broken: MetadataStorage = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("QuotaExceededError"); } };
    expect(loadHistory(broken).warning).not.toBeNull();
    expect(saveHistory(broken, [run])).toContain("session");
    expect(saveHistory(null, [run])).toContain("session");
  });
});
