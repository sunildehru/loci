import type { Hit, IndexReport, Kind, LibraryState, ModelStatus } from "./types";
import { t } from "./i18n";

export type RecipeId = "refresh" | "photos" | "find";
export type StepState = "pending" | "running" | "completed" | "failed" | "cancelled" | "skipped";
export type RunState = "running" | "completed" | "failed" | "cancelled" | "interrupted";
export interface WorkflowStep { title: string; detail: string; state: StepState; note?: string }
export interface Recipe { id: RecipeId; title: string; description: string; icon: "refresh" | "image" | "search"; steps: { title: string; detail: string }[] }
// Text lives in the catalog; getters read it on access so a language
// change shows in the recipe picker and history without rebuilding these.
const recipe = (id: RecipeId, icon: Recipe["icon"]): Recipe => ({
  id,
  icon,
  get title() { return t(`wf.recipe.${id}.title`); },
  get description() { return t(`wf.recipe.${id}.description`); },
  get steps() {
    return ([1, 2, 3] as const).map((n) => ({ title: t(`wf.recipe.${id}.step${n}`), detail: t(`wf.recipe.${id}.step${n}.detail`) }));
  },
});
export const RECIPES: Recipe[] = [recipe("refresh", "refresh"), recipe("photos", "image"), recipe("find", "search")];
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
  if (input.busy) return t("wf.msg.busy");
  if (!input.state) return t("wf.msg.loading");
  const shelf = input.state.shelves.find((s) => s.id === input.shelfId);
  if (!shelf) return t("wf.msg.chooseShelf");
  if (input.recipe === "find" && !input.query.trim()) return t("wf.msg.enterQuery");
  if (input.recipe === "find" && !shelf.cards) return t("wf.msg.emptyShelf");
  if (input.recipe === "photos") {
    if (!input.models) return t("wf.msg.checkModel");
    if (!input.models.visual) return t("wf.msg.noModel");
    if (!shelf.cards) return t("wf.msg.emptyShelfPhotos");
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
  return t("wf.report", { indexed: report.indexed, updated: report.updated, skipped: report.skipped, removed: report.removed }) + (report.errors.length ? ` · ${t("wf.reportErrors", { n: report.errors.length })}` : "");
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
  if (!storage) return { runs: [], warning: t("wf.msg.sessionOnly") };
  try {
    const raw = storage.getItem(HISTORY_KEY);
    if (!raw) return { runs: [], warning: null };
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data) || !data.every(validMetadata)) throw new Error("Invalid history");
    return { runs: data.slice(0, HISTORY_LIMIT).map((r) => r.status === "running" ? { ...r, status: "interrupted" as const, summary: t("wf.msg.interrupted") } : r), warning: null };
  } catch { return { runs: [], warning: t("wf.msg.historyUnreadable") }; }
}
/** Store metadata only, never queries, file paths, snippets, or result bodies. */
export function saveHistory(storage: MetadataStorage | null, runs: RunMetadata[]): string | null {
  try {
    if (!storage) throw new Error("No storage");
    storage.setItem(HISTORY_KEY, JSON.stringify(runs.slice(0, HISTORY_LIMIT).map(({ id, recipe, shelfId, shelfName, startedAt, finishedAt, status, summary, preview }) => ({ id, recipe, shelfId, shelfName, startedAt, finishedAt, status, summary, preview }))));
    return null;
  } catch { return t("wf.msg.historyUnsaved"); }
}
