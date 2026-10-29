import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { mockApi } from "./mock";
import type {
  CardDetail,
  Hit,
  IndexOutcome,
  IndexProgress,
  LibraryState,
  Shelf,
} from "./types";

/** True inside the Tauri webview; false when the UI is opened in a browser. */
export const isDesktop =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const api = {
  async libraryState(): Promise<LibraryState> {
    if (!isDesktop) return mockApi.libraryState();
    return invoke<LibraryState>("library_state");
  },

  async search(query: string, limit = 40): Promise<Hit[]> {
    if (!isDesktop) return mockApi.search(query);
    return invoke<Hit[]>("search", { query, limit });
  },

  async getCard(id: number): Promise<CardDetail | null> {
    if (!isDesktop) return mockApi.getCard(id);
    return invoke<CardDetail | null>("get_card", { id });
  },

  async addShelf(name: string, path: string): Promise<Shelf[]> {
    return invoke<Shelf[]>("add_shelf", { name, path });
  },

  async removeShelf(id: number): Promise<Shelf[]> {
    return invoke<Shelf[]>("remove_shelf", { id });
  },

  async indexShelf(id: number): Promise<IndexOutcome> {
    return invoke<IndexOutcome>("index_shelf", { id });
  },

  async cancelIndex(): Promise<boolean> {
    return invoke<boolean>("cancel_index");
  },

  async openPath(path: string): Promise<void> {
    if (!isDesktop) return;
    return invoke<void>("open_path", { path });
  },

  async pickFolder(): Promise<string | null> {
    if (!isDesktop) return null;
    const picked = await openDialog({ directory: true, multiple: false });
    return typeof picked === "string" ? picked : null;
  },

  async onIndexProgress(handler: (p: IndexProgress) => void): Promise<() => void> {
    if (!isDesktop) return () => {};
    return listen<IndexProgress>("index://progress", (e) => handler(e.payload));
  },
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[i]}`;
}

export function relativeTime(seconds: number | null): string {
  if (!seconds) return "never";
  const delta = Math.max(0, Math.floor(Date.now() / 1000) - seconds);
  if (delta < 60) return "just now";
  if (delta < 3600) return `${Math.floor(delta / 60)} min ago`;
  if (delta < 86400) return `${Math.floor(delta / 3600)} hr ago`;
  if (delta < 86400 * 30) return `${Math.floor(delta / 86400)} days ago`;
  return new Date(seconds * 1000).toLocaleDateString();
}

export function shelfFromPath(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? "Shelf";
}
