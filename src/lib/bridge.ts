// Typed access to the Rust engine. In a browser (preview / design review) the
// mock library answers instead, so the UI can be built without a native shell.
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type {
  CardDetail,
  Hit,
  IndexReport,
  LibraryState,
  Progress,
  Shelf,
} from "./types";
import * as mock from "./mock";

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
  if (!isDesktop) return mock.libraryState().shelves;
  return invoke<Shelf[]>("add_shelf", { name, path });
}

export async function removeShelf(id: number): Promise<Shelf[]> {
  if (!isDesktop) return mock.libraryState().shelves;
  return invoke<Shelf[]>("remove_shelf", { id });
}

export async function search(query: string, limit = 40): Promise<Hit[]> {
  if (!isDesktop) {
    await new Promise((r) => setTimeout(r, 90));
    return mock.search(query, limit);
  }
  return invoke<Hit[]>("search", { query, limit });
}

export async function getCard(id: number): Promise<CardDetail | null> {
  if (!isDesktop) return mock.detail(id);
  return invoke<CardDetail | null>("get_card", { id });
}

export async function recentCards(limit = 40) {
  if (!isDesktop) return mock.recent(limit);
  return invoke<LibraryState["recent"]>("recent_cards", { limit });
}

export function openPath(path: string): Promise<void> {
  if (!isDesktop) return Promise.resolve();
  return invoke("open_path", { path });
}

export function revealPath(path: string): Promise<void> {
  if (!isDesktop) return Promise.resolve();
  return invoke("reveal_path", { path });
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

export async function pickFolder(): Promise<string | null> {
  if (!isDesktop) return "/Users/sunildehru/Research/new-shelf";
  const result = await openDialog({ directory: true, multiple: false, title: "Choose a folder" });
  return typeof result === "string" ? result : null;
}

export function imageSrc(path: string): string {
  if (!isDesktop) return mock.imageFor(path);
  return convertFileSrc(path);
}

export const win = {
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
