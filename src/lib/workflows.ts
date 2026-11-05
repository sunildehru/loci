import type { Hit, IndexReport, Kind, LibraryState, ModelStatus } from "./types";

export type RecipeId = "refresh" | "photos" | "find";
export type StepState = "pending" | "running" | "completed" | "failed" | "cancelled" | "skipped";
export type RunState = "running" | "completed" | "failed" | "cancelled" | "interrupted";
export interface WorkflowStep { title: string; detail: string; state: StepState; note?: string }
export interface Recipe { id: RecipeId; title: string; description: string; icon: "refresh" | "image" | "search"; steps: { title: string; detail: string }[] }
export const RECIPES: Recipe[] = [
  { id: "refresh", title: "Refresh a shelf", description: "Read changes. Keep your library up to date.", icon: "refresh", steps: [
    { title: "Check the shelf", detail: "Confirm that the explicitly selected folder still belongs to your library." },
    { title: "Read changes", detail: "The local engine reads new and changed files, removes missing entries, and reports errors. Originals stay untouched." },
    { title: "Update the library", detail: "Reload shelf counts and recent cards after the engine finishes." },
  ] },
  { id: "photos", title: "Build a photo index", description: "Make indexed photos searchable by what they show.", icon: "image", steps: [
    { title: "Check local models", detail: "Verify the visual model is already installed. This workflow never downloads models." },
    { title: "Embed shelf photos", detail: "Embed unprocessed photos in the selected shelf only, using the installed visual model. Already embedded photos are left alone; zero processed is a valid result." },
    { title: "Update the library", detail: "Reload library counts and model status, using the actual number returned by the engine." },
  ] },
  { id: "find", title: "Find within a shelf", description: "Turn a half-memory into a short list of files.", icon: "search", steps: [
    { title: "Check your scope", detail: "Validate your selected shelf and non-empty search phrase. Search only reads the local index." },
    { title: "Search the shelf", detail: "Ask the engine for up to 40 matching chunks inside this shelf, optionally filtered by file type." },
    { title: "Collect matching files", detail: "Keep one result per file, preserving engine order. Open a result to inspect the real library card." },
  ] },
];
export function recipeFor(id: RecipeId): Recipe { return RECIPES.find((r) => r.id === id)!; }
export function initialSteps(id: RecipeId): WorkflowStep[] { return recipeFor(id).steps.map((s) => ({ ...s, state: "pending" })); }
/** Only the next pending step can start; terminal steps cannot be restarted. */
export function transitionStep(steps: WorkflowStep[], index: number, next: StepState, note?: string): WorkflowStep[] {
  const step = steps[index];
  if (!step) throw new Error("Unknown workflow step");
  const legal = (step.state === "pending" && (next === "skipped" || (next === "running" && steps.slice(0, index).every((s) => s.state === "completed")))) ||
    (step.state === "running" && ["completed", "failed", "cancelled"].includes(next));
  if (!legal) throw new Error(`Invalid step transition: ${step.state} → ${next}`);
  return steps.map((s, i) => i === index ? { ...s, state: next, note } : s);
}
export function stopSteps(steps: WorkflowStep[], status: "failed" | "cancelled", note: string): WorkflowStep[] {
  return steps.map((s) => s.state === "running" ? { ...s, state: status, note } : s.state === "pending" ? { ...s, state: "skipped" } : s);
}
export function prerequisite(input: { recipe: RecipeId; state: LibraryState | null; shelfId: number | null; query: string; models: ModelStatus | null; busy: boolean }): string | null {
  if (input.busy) return "Another library operation is running. Wait for it to finish.";
  if (!input.state) return "Wait for your library to load.";
  const shelf = input.state.shelves.find((s) => s.id === input.shelfId);
  if (!shelf) return "Choose a shelf explicitly before running.";
  if (input.recipe === "find" && !input.query.trim()) return "Enter a phrase or filename to find.";
  if (input.recipe === "find" && !shelf.cards) return "This shelf has no indexed files. Refresh it first.";
  if (input.recipe === "photos") {
    if (!input.models) return "Check the installed visual model first.";
    if (!input.models.visual) return "Visual model missing. Install it explicitly in Settings, then check again.";
    if (!shelf.cards) return "This shelf has no indexed files. Refresh it before building a photo index.";
  }
  return null;
}
export function scopedFiles(hits: Hit[], shelfId: number, kind: Kind | null): Hit[] {
  const seen = new Set<number>();
  return hits.filter((h) => {
    if (h.shelf_id !== shelfId || (kind !== null && h.kind !== kind) || seen.has(h.card_id)) return false;
    seen.add(h.card_id); return true;
  });
}
export function reportSummary(report: IndexReport): string {
  return `${report.indexed} new · ${report.updated} updated · ${report.skipped} skipped · ${report.removed} removed${report.errors.length ? ` · ${report.errors.length} errors` : ""}`;
}
export interface RunMetadata {
  id: string; recipe: RecipeId; shelfId: number; shelfName: string; startedAt: number; finishedAt: number | null;
  status: RunState; summary: string; preview: boolean;
}
export const HISTORY_KEY = "mnemoteca.workflows.runs.v1";
export const HISTORY_LIMIT = 12;
export interface MetadataStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export function browserStorage(): MetadataStorage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}
function validMetadata(v: unknown): v is RunMetadata {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return typeof r.id === "string" && RECIPES.some((x) => x.id === r.recipe) && typeof r.shelfId === "number" && Number.isFinite(r.shelfId) && typeof r.shelfName === "string" &&
    typeof r.startedAt === "number" && Number.isFinite(r.startedAt) && (r.finishedAt === null || (typeof r.finishedAt === "number" && Number.isFinite(r.finishedAt))) &&
    ["running", "completed", "failed", "cancelled", "interrupted"].includes(String(r.status)) && typeof r.summary === "string" && typeof r.preview === "boolean";
}
export function loadHistory(storage: MetadataStorage | null): { runs: RunMetadata[]; warning: string | null } {
  if (!storage) return { runs: [], warning: "Run history is available for this session only; local storage is unavailable." };
  try {
    const raw = storage.getItem(HISTORY_KEY);
    if (!raw) return { runs: [], warning: null };
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data) || !data.every(validMetadata)) throw new Error("Invalid history");
    return { runs: data.slice(0, HISTORY_LIMIT).map((r) => r.status === "running" ? { ...r, status: "interrupted" as const, summary: "App closed before completion could be confirmed." } : r), warning: null };
  } catch { return { runs: [], warning: "Saved run history could not be read. You can still run workflows." }; }
}
/** Store metadata only, never queries, file paths, snippets, or result bodies. */
export function saveHistory(storage: MetadataStorage | null, runs: RunMetadata[]): string | null {
  try {
    if (!storage) throw new Error("No storage");
    storage.setItem(HISTORY_KEY, JSON.stringify(runs.slice(0, HISTORY_LIMIT).map(({ id, recipe, shelfId, shelfName, startedAt, finishedAt, status, summary, preview }) => ({ id, recipe, shelfId, shelfName, startedAt, finishedAt, status, summary, preview }))));
    return null;
  } catch { return "Run history could not be saved locally. Runs remain available in this session."; }
}
