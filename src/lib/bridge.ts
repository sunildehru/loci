// Typed access to the Rust engine. In a browser (preview / design review) the
// mock library answers instead, so the UI can be built without a native shell.
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type {
  CardDetail,
  DownloadProgress,
  Hit,
  Kind,
  IndexReport,
  LibraryState,
  ModelStatus,
  Progress,
  Shelf,
  VisualProgress,
} from "./types";
import * as mock from "./mock";
import type { SearchResult as RawSearchResult } from "./generated/SearchResult";
import type { Collection } from "./generated/Collection";
import type { ShelfRules } from "./generated/ShelfRules";

export type SearchResult = Omit<RawSearchResult, "hits"> & { hits: Hit[] };
export type { Collection, ShelfRules };

export const isDesktop =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function platform(): "mac" | "windows" | "linux" {
  const ua = navigator.userAgent;
  if (/Mac/i.test(ua)) return "mac";
  if (/Win/i.test(ua)) return "windows";
  return "linux";
}

export async function libraryState(): Promise<LibraryState> {
  if (!isDesktop) return mock.libraryState();
  return invoke<LibraryState>("library_state");
}

export async function addShelf(name: string, path: string): Promise<Shelf[]> {
  if (!isDesktop) return mock.addShelf(name, path);
  return invoke<Shelf[]>("add_shelf", { name, path });
}

export async function removeShelf(id: number): Promise<Shelf[]> {
  if (!isDesktop) return mock.removeShelf(id);
  return invoke<Shelf[]>("remove_shelf", { id });
}

/** Full search: hits plus how the query was understood. */
export async function searchFull(query: string, limit = 40, shelfId: number | null = null, kind: Kind | null = null): Promise<SearchResult> {
  if (!isDesktop) {
    await new Promise((r) => setTimeout(r, 90));
    return mock.searchFull(query, limit, shelfId, kind);
  }
  const raw = await invoke<RawSearchResult>("search", { query, limit, shelfId, kind });
  return raw as SearchResult;
}

export async function search(query: string, limit = 40, shelfId: number | null = null, kind: Kind | null = null): Promise<Hit[]> {
  return (await searchFull(query, limit, shelfId, kind)).hits;
}

export async function getCard(id: number): Promise<CardDetail | null> {
  if (!isDesktop) return mock.detail(id);
  return invoke<CardDetail | null>("get_card", { id });
}

export async function recentCards(limit = 40, shelfId: number | null = null) {
  if (!isDesktop) return mock.recent(limit, shelfId);
  return invoke<LibraryState["recent"]>("recent_cards", { limit, shelfId });
}

/** Open a card's file. The shell resolves and confines the path itself. */
export function openCard(id: number): Promise<void> {
  if (!isDesktop) return Promise.resolve();
  return invoke("open_card", { id });
}

export function revealCard(id: number): Promise<void> {
  if (!isDesktop) return Promise.resolve();
  return invoke("reveal_card", { id });
}

export function cancelIndex(): Promise<boolean> {
  if (!isDesktop) return Promise.resolve(true);
  return invoke<boolean>("cancel_index");
}

/** Returns an unsubscribe function. */
export function onIndexProgress(handler: (p: Progress) => void): () => void {
  if (!isDesktop) return () => {};
  let unlisten: (() => void) | null = null;
  let stopped = false;
  import("@tauri-apps/api/event").then(({ listen }) => {
    listen<Progress>("index://progress", (e) => handler(e.payload)).then((fn) => {
      if (stopped) fn();
      else unlisten = fn;
    });
  });
  return () => {
    stopped = true;
    unlisten?.();
  };
}

export function runIndex(
  shelfId: number,
  onProgress: (p: Progress) => void,
): { done: Promise<IndexReport>; cancel: () => void } {
  if (!isDesktop) {
    let cancelFn: () => void = () => {};
    const done = new Promise<IndexReport>((resolve) => {
      cancelFn = mock.simulateIndex(shelfId, onProgress, resolve);
    });
    return { done, cancel: () => cancelFn() };
  }
  return {
    done: invoke<IndexReport>("index_shelf", { id: shelfId }),
    cancel: () => void cancelIndex(),
  };
}

export async function modelStatus(): Promise<ModelStatus> {
  if (!isDesktop) return mock.modelStatus();
  return invoke<ModelStatus>("model_status");
}

/** Returns an unsubscribe function for download progress. */
export function onModelsProgress(handler: (p: DownloadProgress) => void): () => void {
  return listenOnce<DownloadProgress>("models://progress", handler);
}

export function onVisualProgress(handler: (p: VisualProgress) => void): () => void {
  return listenOnce<VisualProgress>("visual://progress", handler);
}

function listenOnce<T>(event: string, handler: (p: T) => void): () => void {
  if (!isDesktop) return () => {};
  let unlisten: (() => void) | null = null;
  let stopped = false;
  import("@tauri-apps/api/event").then(({ listen }) => {
    listen<T>(event, (e) => handler(e.payload)).then((fn) => {
      if (stopped) fn();
      else unlisten = fn;
    });
  });
  return () => {
    stopped = true;
    unlisten?.();
  };
}

export async function downloadModels(
  kind: "ocr" | "visual" | "text",
  onProgress?: (p: DownloadProgress) => void,
): Promise<void> {
  if (!isDesktop) return mock.simulateDownload(kind, onProgress);
  return invoke<void>("download_models", { kind });
}

export async function visualIndex(
  onProgress?: (p: VisualProgress) => void,
  shelfId: number | null = null,
): Promise<number> {
  if (!isDesktop) return mock.simulateVisualIndex(onProgress, shelfId);
  return invoke<number>("visual_index", { shelfId });
}

export async function pickFolder(): Promise<string | null> {
  if (!isDesktop) return "/Users/sunildehru/Research/new-shelf";
  const result = await openDialog({ directory: true, multiple: false, title: t("dialog.chooseFolder") });
  return typeof result === "string" ? result : null;
}

/** A URL pdf.js can fetch a shelf's PDF from (the asset protocol on desktop). */
export function pdfSrc(path: string): string {
  if (!isDesktop) return mock.pdfFor(path);
  return convertFileSrc(path);
}

export function imageSrc(path: string): string {
  if (!isDesktop) return mock.imageFor(path);
  return convertFileSrc(path);
}

export const win = {
  startDragging: () => isDesktop && getCurrentWindow().startDragging(),
  minimize: () => isDesktop && getCurrentWindow().minimize(),
  toggleMaximize: () => isDesktop && getCurrentWindow().toggleMaximize(),
  close: () => isDesktop && getCurrentWindow().close(),
};

/** Native drag-and-drop of folders/files, used to add shelves in one gesture. */
export function onFileDrop(handler: (paths: string[]) => void): () => void {
  if (!isDesktop) return () => {};
  let unlisten: (() => void) | null = null;
  let stopped = false;
  getCurrentWebview()
    .onDragDropEvent((event) => {
      if (event.payload.type === "drop") handler(event.payload.paths);
    })
    .then((fn) => {
      if (stopped) fn();
      else unlisten = fn;
    });
  return () => {
    stopped = true;
    unlisten?.();
  };
}

export type Diagnostics = {
  version: string;
  os: string;
  arch: string;
  schema: number;
  shelves: number;
  cards: number;
  chunks: number;
  embedded_images: number;
  ocr_engines: string[];
  visual_model: boolean;
  index_threads: number;
  logs_dir: string;
};

/** Redacted capability/version report for bug reports. */
export async function diagnostics(): Promise<Diagnostics> {
  if (!isDesktop) {
    const s = mock.libraryState().stats;
    return {
      version: "0.4.0-sample",
      os: "browser",
      arch: "n/a",
      schema: 0,
      shelves: s.shelves,
      cards: s.cards,
      chunks: s.chunks,
      embedded_images: s.visual,
      ocr_engines: [],
      visual_model: false,
      index_threads: 1,
      logs_dir: "(sample library: no logs)",
    };
  }
  return invoke<Diagnostics>("diagnostics");
}

export function openLogs(): Promise<void> {
  if (!isDesktop) return Promise.resolve();
  return invoke("open_logs");
}

/** The tray menu is built in Rust; it takes its words from the interface. */
export function setTrayLabels(labels: { open: string; search: string; quit: string }): Promise<void> {
  if (!isDesktop) return Promise.resolve();
  return invoke("set_tray_labels", labels);
}

// ---- curation ---------------------------------------------------------

export type CardExtras = { tags: string[]; note: string | null; collections: number[] };

export async function cardExtras(id: number): Promise<CardExtras> {
  if (!isDesktop) return mock.cardExtras(id);
  return invoke<CardExtras>("card_extras", { id });
}

export async function setTags(id: number, tags: string[]): Promise<string[]> {
  if (!isDesktop) return mock.setTags(id, tags);
  return invoke<string[]>("set_tags", { id, tags });
}

export async function setNote(id: number, note: string): Promise<void> {
  if (!isDesktop) return mock.setNote(id, note);
  return invoke<void>("set_note", { id, note });
}

export async function allTags(): Promise<[string, number][]> {
  if (!isDesktop) return mock.allTags();
  return invoke<[string, number][]>("all_tags");
}

export async function collections(): Promise<Collection[]> {
  if (!isDesktop) return mock.collections();
  return invoke<Collection[]>("collections");
}

export async function createCollection(name: string, query: string | null = null): Promise<Collection[]> {
  if (!isDesktop) return mock.createCollection(name, query);
  return invoke<Collection[]>("create_collection", { name, query });
}

export async function renameCollection(id: number, name: string): Promise<Collection[]> {
  if (!isDesktop) return mock.renameCollection(id, name);
  return invoke<Collection[]>("rename_collection", { id, name });
}

export async function deleteCollection(id: number): Promise<Collection[]> {
  if (!isDesktop) return mock.deleteCollection(id);
  return invoke<Collection[]>("delete_collection", { id });
}

export async function addToCollection(id: number, cardId: number): Promise<void> {
  if (!isDesktop) return mock.addToCollection(id, cardId);
  return invoke<void>("add_to_collection", { id, cardId });
}

export async function removeFromCollection(id: number, cardId: number): Promise<void> {
  if (!isDesktop) return mock.removeFromCollection(id, cardId);
  return invoke<void>("remove_from_collection", { id, cardId });
}

export async function collectionCards(id: number): Promise<LibraryState["recent"]> {
  if (!isDesktop) return mock.collectionCards(id);
  return invoke<LibraryState["recent"]>("collection_cards", { id });
}

export async function shelfRules(id: number): Promise<ShelfRules> {
  if (!isDesktop) return mock.shelfRules(id);
  return invoke<ShelfRules>("shelf_rules", { id });
}

export async function setShelfRules(id: number, rules: ShelfRules): Promise<ShelfRules> {
  if (!isDesktop) return mock.setShelfRules(id, rules);
  return invoke<ShelfRules>("set_shelf_rules", { id, rules });
}

export async function textIndex(onProgress?: (p: VisualProgress) => void, shelfId: number | null = null): Promise<number> {
  if (!isDesktop) return mock.simulateTextIndex(onProgress);
  const stop = onProgress ? listenOnce<VisualProgress>("text://progress", onProgress) : () => {};
  try { return await invoke<number>("text_index", { shelfId }); } finally { stop(); }
}

// ---- Call, related, duplicates, timeline, places ----------------------

export type { Answer } from "./generated/Answer";
export type { DuplicateGroup } from "./generated/DuplicateGroup";
export type { MonthBucket } from "./generated/MonthBucket";
export type { Place } from "./generated/Place";
import type { Answer } from "./generated/Answer";
import type { DuplicateGroup } from "./generated/DuplicateGroup";
import type { MonthBucket } from "./generated/MonthBucket";
import type { Place } from "./generated/Place";
import { t } from "./i18n";
import type { DayBucket } from "./generated/DayBucket";

export async function ask(question: string, shelfId: number | null = null): Promise<Answer> {
  if (!isDesktop) { await new Promise(r => setTimeout(r, 350)); return mock.ask(question); }
  return invoke<Answer>("ask", { question, shelfId });
}

export async function related(id: number, limit = 8): Promise<Hit[]> {
  if (!isDesktop) return mock.related(id, limit);
  return invoke<Hit[]>("related", { id, limit });
}

export async function duplicates(shelfId: number | null = null): Promise<DuplicateGroup[]> {
  if (!isDesktop) return mock.duplicates() as DuplicateGroup[];
  return invoke<DuplicateGroup[]>("duplicates", { shelfId });
}

export async function timeline(shelfId: number | null = null): Promise<MonthBucket[]> {
  if (!isDesktop) return mock.timeline(shelfId);
  return invoke<MonthBucket[]>("timeline", { shelfId });
}

/** Files changed per local day over the last `days` days, newest first. */
export async function activityDays(days = 7, shelfId: number | null = null): Promise<DayBucket[]> {
  if (!isDesktop) return mock.activityDays(days, shelfId);
  return invoke<DayBucket[]>("activity_days", { days, shelfId });
}

export async function monthCards(month: string, shelfId: number | null = null): Promise<LibraryState["recent"]> {
  if (!isDesktop) return mock.monthCards(month, shelfId);
  return invoke<LibraryState["recent"]>("month_cards", { month, shelfId });
}

export async function places(shelfId: number | null = null): Promise<Place[]> {
  if (!isDesktop) return mock.places(shelfId);
  return invoke<Place[]>("places", { shelfId });
}

// ---- settings, privacy ------------------------------------------------

export type AppSettings = mock.SampleSettings;

export async function getSettings(): Promise<AppSettings> {
  if (!isDesktop) return mock.getSettings();
  return invoke<AppSettings>("get_settings");
}

export async function setSetting(key: string, value: string): Promise<AppSettings> {
  if (!isDesktop) return mock.setSetting(key, value);
  return invoke<AppSettings>("set_setting", { key, value });
}

export async function forgetCard(id: number, exclude: boolean): Promise<void> {
  if (!isDesktop) return mock.forgetCard(id);
  return invoke<void>("forget_card", { id, exclude });
}

export async function exportLibrary(): Promise<string | null> {
  if (!isDesktop) return null;
  const { save } = await import("@tauri-apps/plugin-dialog");
  const stamp = new Date().toISOString().slice(0, 10);
  const dest = await save({ title: t("dialog.backup"), defaultPath: `mnemoteca-${stamp}.mnemoteca`, filters: [{ name: t("dialog.libraryFile"), extensions: ["mnemoteca", "db"] }] });
  if (!dest) return null;
  await invoke<void>("export_library", { dest });
  return dest;
}

export async function stageRestore(): Promise<number | null> {
  if (!isDesktop) return null;
  const source = await openDialog({ title: t("dialog.restore"), multiple: false, filters: [{ name: t("dialog.libraryFile"), extensions: ["mnemoteca", "db"] }] });
  if (typeof source !== "string") return null;
  return invoke<number>("stage_restore", { source });
}

/** The OS-wide quick-search shortcut (desktop only). */
export function onQuickSearch(handler: () => void): () => void {
  return listenOnce<null>("app://quick-search", () => handler());
}

/** A watched shelf finished refreshing in the background. */
export function onWatchFinished(handler: () => void): () => void {
  return listenOnce<unknown>("watch://finished", () => handler());
}

/** This date in earlier years. */
export async function onThisDay(limit = 12): Promise<LibraryState["recent"]> {
  if (!isDesktop) return mock.onThisDay(limit);
  return invoke<LibraryState["recent"]>("on_this_day", { limit });
}

/** Shelves the app is watching right now. The sample watches every shelf. */
export async function watchedShelves(): Promise<number[]> {
  if (!isDesktop) return mock.libraryState().shelves.map(s => s.id);
  return invoke<number[]>("watched_shelves");
}
