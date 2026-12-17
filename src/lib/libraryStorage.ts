// Synchronous storage for interface state, backed by the library database
// on desktop (so it is backed up and restored with the library) and by
// localStorage in the browser preview. Call hydrateLibraryStorage() once
// before the app renders.
import { invoke } from "@tauri-apps/api/core";
import { isDesktop } from "./bridge";
import type { MetadataStorage } from "./workflows";

/** Webview keys and the library keys they move to. */
export const UI_KEYS: Record<string, string> = {
  "mnemoteca.saved-searches.v1": "ui.saved_searches",
  "mnemoteca.workflows.runs.v1": "ui.workflow_runs",
};

const cache = new Map<string, string>();
let ready = false;

type Backend = {
  load: () => Promise<Record<string, string>>;
  save: (key: string, value: string) => Promise<void>;
  legacy: Pick<Storage, "getItem" | "removeItem"> | null;
};

function desktopBackend(): Backend {
  let legacy: Backend["legacy"] = null;
  try { legacy = window.localStorage; } catch { /* none */ }
  return {
    load: () => invoke<Record<string, string>>("get_ui_state"),
    save: (key, value) => invoke<void>("set_ui_state", { key, value }),
    legacy,
  };
}

/**
 * Load interface state from the library. Values still only in webview
 * storage (from 0.3) are moved over once, then removed there.
 */
export async function hydrateLibraryStorage(backend: Backend | null = isDesktop ? desktopBackend() : null): Promise<void> {
  if (!backend) return;
  let stored: Record<string, string> = {};
  try { stored = await backend.load(); } catch { /* fall back to an empty, session-only cache */ }
  for (const [webKey, libKey] of Object.entries(UI_KEYS)) {
    const value = stored[libKey] ?? backend.legacy?.getItem(webKey) ?? null;
    if (value === null) continue;
    cache.set(webKey, value);
    if (stored[libKey] === undefined) {
      try { await backend.save(libKey, value); backend.legacy?.removeItem(webKey); } catch { /* retry next launch */ }
    }
  }
  ready = true;
  activeBackend = backend;
}

let activeBackend: Backend | null = null;

/** The storage saved searches and workflow history use. */
export function libraryStorage(): MetadataStorage | null {
  if (!ready || !activeBackend) {
    try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
  }
  const backend = activeBackend;
  return {
    getItem: key => cache.get(key) ?? null,
    setItem: (key, value) => {
      cache.set(key, value);
      const libKey = UI_KEYS[key];
      if (libKey) void backend.save(libKey, value).catch(() => { /* kept for this session */ });
    },
  };
}

/** Test hook. */
export function resetLibraryStorage() { cache.clear(); ready = false; activeBackend = null; }
