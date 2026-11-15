import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { CommandPalette } from "./components/CommandPalette";
import { Toast, type ToastData } from "./components/Feedback";
import { Inspector } from "./components/Inspector";
import { ShelfDialog } from "./components/ShelfDialog";
import { Sidebar, type View } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import {
  addShelf as bridgeAddShelf,
  getCard,
  libraryState,
  onFileDrop,
  recentCards,
  onIndexProgress,
  openCard as openCardFile,
  removeShelf as bridgeRemoveShelf,
  revealCard as revealCardFile,
  runIndex,
  search as bridgeSearch,
} from "./lib/bridge";
import { basename } from "./lib/format";
import { viewVariants } from "./lib/motion";
import { useTheme } from "./lib/theme";
import type {
  Card,
  CardDetail,
  Hit,
  Kind,
  IndexReport,
  LibraryState,
  Progress,
} from "./lib/types";
import { LibraryView } from "./views/LibraryView";
import { SearchView } from "./views/SearchView";
import { SettingsView } from "./views/SettingsView";

import { WorkflowsView } from "./views/WorkflowsView";
import { decodeSaved, searchKey, toggleSaved, SAVED_KEY, type SavedSearch } from "./lib/savedSearch";

const CRUMB: Record<View, string> = { library: "Library", search: "Search", settings: "Settings", workflows: "Workflows" };

export default function App() {
  const themeState = useTheme();
  const [state, setState] = useState<LibraryState | null>(null);
  const [view, setView] = useState<View>("library");
  const [shelfFilter, setShelfFilter] = useState<number | null>(null);

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const [kindFilter, setKindFilter] = useState<Kind | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  const [openCard, setOpenCard] = useState<Card | null>(null);
  const [detail, setDetail] = useState<CardDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [indexingShelf, setIndexingShelf] = useState<number | null>(null);
  const toastId = useRef(0);
  const activeRun = useRef<ReturnType<typeof runIndex> | null>(null);
  const detailRequest = useRef(0);
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [shelfCards, setShelfCards] = useState<{id:number;cards:Card[]} | null>(null);
  const [saved, setSaved] = useState<SavedSearch[]>(() => { try {return decodeSaved(localStorage.getItem(SAVED_KEY));} catch {return [];} });
  const [visited, setVisited] = useState({workflows:false, settings:false});
  const [loadFailed, setLoadFailed] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const closeDetail = useCallback(() => { detailRequest.current++; setOpenCard(null); setDetail(null); }, []);


  const notify = useCallback((title: string, body?: string, tone?: "ok" | "warn") => {
    toastId.current += 1;
    setToast({ id: toastId.current, title, body, tone });
  }, []);

  const refresh = useCallback(async () => {
    try {
      setState(await libraryState());
      setLoadFailed(false);
    } catch (e) {
      setLoadFailed(true);
      notify("Could not read the library", String(e), "warn");
    }
  }, [notify]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => onIndexProgress(setProgress), []);

  useEffect(() => {
    if (shelfFilter === null || view !== "library") return;
    let live = true;
    recentCards(32, shelfFilter).then(cards => { if (live) setShelfCards({id:shelfFilter, cards}); })
      .catch(e => { if (live) notify("Could not read this shelf", String(e), "warn"); });
    return () => { live = false; };
  }, [shelfFilter, state, view, notify]);

  // Never allow a slow earlier inference to overwrite a newer query or scope.
  useEffect(() => {
    let current = true;
    if (view !== "search" || !query.trim()) { setHits([]); setSearching(false); return; }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const found = await bridgeSearch(query.trim(), 60, shelfFilter, kindFilter);
        if (!current) return;
        setHits(found);
        setSelected(prev => found.some(h => h.card_id === prev) ? prev : found[0]?.card_id ?? null);
      } catch (e) {
        if (current) { setHits([]); notify("Search could not finish", String(e), "warn"); }
      } finally { if (current) setSearching(false); }
    }, 140);
    return () => { current = false; window.clearTimeout(timer); };
  }, [query, kindFilter, shelfFilter, state, view, notify]);

  const saveSearches = (next: SavedSearch[]) => {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); setSaved(next); }
    catch { notify("Could not save this search", "Local storage is unavailable.", "warn"); }
  };
  const recallSearch = (s: SavedSearch) => {
    if (s.shelfId !== null && !state?.shelves.some(sh => sh.id === s.shelfId)) { notify("Shelf no longer available", "Remove this saved search or add the folder again.", "warn"); return; }
    closeDetail(); setQuery(s.query); setKindFilter(s.kind); setShelfFilter(s.shelfId); setFocusRequest(n=>n+1);
  };

  const openById = useCallback(async (id: number, fallback?: Partial<Card>) => {
    const request = ++detailRequest.current;
    const placeholder: Card = {
      id,
      shelf_id: fallback?.shelf_id ?? 0,
      title: fallback?.title ?? "Loading…",
      path: fallback?.path ?? "",
      ext: fallback?.ext ?? "",
      kind: fallback?.kind ?? "file",
      meta: fallback?.meta ?? "{}",
      size: fallback?.size ?? 0,
      modified: fallback?.modified ?? 0,
      excerpt: fallback?.excerpt ?? "",
    };
    setOpenCard(placeholder);
    setDetail(null);
    setDetailLoading(true);
    try {
      const d = await getCard(id);
      if (request !== detailRequest.current) return;
      if (d) {
        setDetail(d);
        setOpenCard(d.card);
      } else { closeDetail(); notify("This file is no longer indexed"); }
    } catch (e) {
      if (request === detailRequest.current) { closeDetail(); notify("Could not read file details", String(e), "warn"); }
    } finally { if (request === detailRequest.current) setDetailLoading(false); }
  }, [closeDetail, notify]);

  const openHit = useCallback(
    (hit: Hit) =>
      openById(hit.card_id, {
        title: hit.title,
        path: hit.path,
        ext: hit.ext,
        kind: hit.kind,
        shelf_id: hit.shelf_id,
        excerpt: hit.snippet.replace(/[«»]/g, ""),
      }),
    [openById],
  );

  // One owner for native and sample scan lifecycles, shared across views.
  const runShelf = useCallback(async (shelfId: number): Promise<IndexReport> => {
    if (activeRun.current) throw new Error("Another shelf is being indexed.");
    const run = runIndex(shelfId, setProgress); activeRun.current = run;
    setIndexingShelf(shelfId); setProgress({seen:0,indexed:0,skipped:0,queued:0,failed:0,current:""});
    try { const report = await run.done; await refresh(); return report; }
    finally { activeRun.current = null; setProgress(null); setIndexingShelf(null); }
  }, [refresh]);
  const cancelShelf = useCallback(() => activeRun.current?.cancel(), []);
  const startIndex = useCallback(async (id: number) => {
    if (workflowBusy || settingsBusy || activeRun.current) { notify("Another operation is running", "Wait for it to finish before starting a new scan."); return; }
    try {
      const r = await runShelf(id);
      const changed = r.indexed + r.updated;
      notify(r.cancelled ? "Scan stopped" : changed ? `${changed} file${changed === 1 ? "" : "s"} indexed` : r.errors.length ? "Scan finished with warnings" : "Shelf is up to date",
        `${r.skipped} skipped · ${r.removed} removed · ${(r.duration_ms/1000).toFixed(1)}s${r.embedded ? ` · ${r.embedded} photos embedded` : ""}${r.errors.length ? ` · ${r.errors.length} warnings` : ""}`, r.errors.length ? "warn" : "ok");
    } catch (e) { notify("Indexing failed", String(e), "warn"); }
  }, [runShelf, workflowBusy, settingsBusy, notify]);

  const addShelf = useCallback(
    async (name: string, path: string) => {
      const shelves = await bridgeAddShelf(name, path);
      await refresh();
      const created = shelves.find((s) => s.path === path);
      notify(`“${name}” added`, "Reading the folder now.");
      if (created) startIndex(created.id);
    },
    [notify, refresh, startIndex],
  );

  const removeShelf = useCallback(
    async (id: number) => {
      const shelf = state?.shelves.find((s) => s.id === id);
      try { await bridgeRemoveShelf(id); } catch (e) { notify("Could not remove this shelf", String(e), "warn"); return; }
      if (shelfFilter === id) setShelfFilter(null);
      if (openCard?.shelf_id === id) closeDetail();
      await refresh();
      notify(`Removed “${shelf?.name ?? "shelf"}”`, "Your files were not touched.");
    },
    [closeDetail, openCard, refresh, shelfFilter, state, notify],
  );

  // Drag a folder onto the window to shelve it.
  useEffect(
    () =>
      onFileDrop((paths) => {
        const first = paths[0];
        if (!first) return;
        const name = basename(first);
        addShelf(name, first).catch((e) => notify("Could not add that folder", String(e), "warn"));
      }),
    [addShelf, notify],
  );

  // Global keyboard: palette, search focus, navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen || e.isComposing) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setPaletteOpen(false); closeDetail(); setView("search"); setFocusRequest(n=>n+1);
      } else if (e.key === "Escape") {
        if (paletteOpen) setPaletteOpen(false);
        else if (openCard) closeDetail();
        else if (query) setQuery("");
      } else if (view === "search" && hits.length && !searching && !openCard && !paletteOpen && document.activeElement?.tagName === "INPUT") {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const i = hits.findIndex((h) => h.card_id === selected);
          const next = e.key === "ArrowDown" ? Math.min(hits.length - 1, i + 1) : Math.max(0, i - 1);
          setSelected(hits[next].card_id);
        } else if (e.key === "Enter" && selected) {
          e.preventDefault();
          const hit = hits.find((h) => h.card_id === selected);
          if (hit) openHit(hit);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialogOpen, closeDetail, paletteOpen, openCard, query, searching, view, hits, selected, openHit]);

  const go = (v: View) => {
    setView(v);
    closeDetail();
    if (v === "search") setFocusRequest(n=>n+1);
    if (v === "settings" || v === "workflows") setVisited(prev => ({...prev, [v]: true}));
  };

  const activeShelf = state?.shelves.find((s) => s.id === shelfFilter) ?? null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <TitleBar crumb={CRUMB[view]} indexing={indexingShelf !== null} onPalette={() => setPaletteOpen(true)}
          themePref={themeState.pref} theme={themeState.theme} onTheme={themeState.toggle} />

        <div className="app-body">
          <Sidebar
            view={view}
            shelves={state?.shelves ?? []}
            stats={state?.stats ?? null}
            activeShelf={shelfFilter}
            onView={go}
            onShelf={(id) => {
              setShelfFilter(id);
              go("library");
            }}
            onAddShelf={() => setDialogOpen(true)}
          />

          <main className={`main ${openCard ? "has-inspector" : ""}`}>
            {indexingShelf !== null && (
              <div className="run-banner" role="status">
                <span className="dot pulse"/> Reading shelf · {progress?.seen ?? 0} checked
                <span className="mono">{progress?.current ? basename(progress.current) : "Starting…"}</span>
                <button onClick={cancelShelf}>Stop scan</button>
              </div>
            )}
            {loadFailed && <button className="btn ghost load-retry" onClick={refresh}>Library unavailable · Retry</button>}
            <AnimatePresence mode="wait" initial={false}>
              {(view === "library" || view === "search") && <motion.div key={view} className="view-wrap" variants={viewVariants} initial="initial" animate="animate" exit="exit">
                {view === "library" && (
                  <LibraryView
                    state={state}
                    loading={!state && !loadFailed}
                    shelfRecent={shelfCards?.id === shelfFilter ? shelfCards.cards : null}
                    activeShelf={shelfFilter}
                    indexingShelf={indexingShelf}
                    onOpenCard={(c) => openById(c.id, c)}
                    onAddShelf={() => setDialogOpen(true)}
                    onIndexShelf={startIndex}
                    onClearShelf={() => setShelfFilter(null)}
                    onFilter={setShelfFilter}
                  />
                )}
                {view === "search" && (
                  <SearchView
                    query={query}
                    focusRequest={focusRequest}
                    saved={saved}
                    shelfId={shelfFilter}
                    shelves={state?.shelves ?? []}
                    onRecall={recallSearch}
                    onShelf={setShelfFilter}
                    onSave={s => saveSearches(toggleSaved(saved, s))}
                    onForget={s => saveSearches(saved.filter(x => searchKey(x) !== searchKey(s)))}
                    onQuery={setQuery}
                    hits={hits}
                    searching={searching}
                    kindFilter={kindFilter}
                    onKind={setKindFilter}
                    stats={state?.stats ?? null}
                    activeShelfName={activeShelf?.name ?? null}
                    selected={selected}
                    onSelect={setSelected}
                    onOpen={openHit}
                  />
                )}
              </motion.div>}
            </AnimatePresence>
            {visited.workflows && <div className="view-wrap" hidden={view !== "workflows"}>
              <WorkflowsView state={state} active={view === "workflows"} progress={progress} externalBusy={settingsBusy}
                onRefresh={refresh} onOpenCard={openById} onSettings={() => go("settings")} indexingShelf={indexingShelf}
                onRunShelf={runShelf} onCancelShelf={cancelShelf} onBusyChange={setWorkflowBusy} />
            </div>}
            {visited.settings && <div className="view-wrap" hidden={view !== "settings"}>
              <SettingsView stats={state?.stats ?? null} shelves={state?.shelves ?? []} onAddShelf={() => setDialogOpen(true)}
                onRemoveShelf={removeShelf} onIndexShelf={startIndex} indexingShelf={indexingShelf}
                active={view === "settings"} externalBusy={workflowBusy} onBusyChange={setSettingsBusy} onRefresh={refresh} />
            </div>}
          </main>

          <Inspector
            card={openCard}
            detail={detail}
            loading={detailLoading}
            onClose={closeDetail}
            onOpen={(c) => openCardFile(c.id).catch(() => notify("Could not open that file", c.path, "warn"))}
            onReveal={(c) => revealCardFile(c.id).catch(() => notify("Could not reveal that file", c.path, "warn"))}
          />
        </div>

        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          shelves={state?.shelves ?? []}
          recent={state?.recent ?? []}
          onOpenCard={(c) => openById(c.id, c)}
          onView={go}
          onShelf={(id) => {
            setShelfFilter(id);
            go("library");
          }}
          onAddShelf={() => setDialogOpen(true)}
        />

        <ShelfDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSubmit={addShelf} />
        <Toast toast={toast} onDone={() => setToast(null)} />
      </div>
    </MotionConfig>
  );
}
