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
  onIndexProgress,
  openPath,
  removeShelf as bridgeRemoveShelf,
  revealPath,
  runIndex,
  search as bridgeSearch,
} from "./lib/bridge";
import { basename } from "./lib/format";
import { viewVariants } from "./lib/motion";
import type {
  Card,
  CardDetail,
  Hit,
  Kind,
  LibraryState,
  Progress,
} from "./lib/types";
import { LibraryView } from "./views/LibraryView";
import { SearchView } from "./views/SearchView";
import { SettingsView } from "./views/SettingsView";

const CRUMB: Record<View, string> = { library: "Library", search: "Search", settings: "Settings" };

export default function App() {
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

  const notify = useCallback((title: string, body?: string, tone?: "ok" | "warn") => {
    toastId.current += 1;
    setToast({ id: toastId.current, title, body, tone });
  }, []);

  const refresh = useCallback(async () => {
    try {
      setState(await libraryState());
    } catch (e) {
      notify("Could not read the library", String(e), "warn");
    }
  }, [notify]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => onIndexProgress(setProgress), []);

  // Debounced search.
  useEffect(() => {
    if (view !== "search") return;
    const q = query.trim();
    if (!q) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const found = await bridgeSearch(q, 60);
        const filtered = found.filter(
          (h) => (!kindFilter || h.kind === kindFilter) && (!shelfFilter || h.shelf_id === shelfFilter),
        );
        setHits(filtered);
        setSelected((prev) => (filtered.some((h) => h.card_id === prev) ? prev : filtered[0]?.card_id ?? null));
      } finally {
        setSearching(false);
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [query, kindFilter, shelfFilter, view]);

  const openById = useCallback(async (id: number, fallback?: Partial<Card>) => {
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
      if (d) {
        setDetail(d);
        setOpenCard(d.card);
      }
    } finally {
      setDetailLoading(false);
    }
  }, []);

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

  const startIndex = useCallback(
    async (shelfId: number) => {
      if (indexingShelf !== null) return;
      setIndexingShelf(shelfId);
      setProgress({ seen: 0, indexed: 0, skipped: 0, current: "" });
      const run = runIndex(shelfId, setProgress);
      try {
        const report = await run.done;
        await refresh();
        if (report.cancelled) {
          notify("Index run stopped", `Kept ${report.indexed} cards from this pass.`);
        } else {
          const kinds = Object.keys(report.by_kind).length;
          notify(
            `Read ${report.indexed + report.updated} files`,
            `${kinds} formats · ${(report.duration_ms / 1000).toFixed(1)}s${report.errors.length ? ` · ${report.errors.length} skipped` : ""}`,
          );
        }
      } catch (e) {
        notify("Indexing failed", String(e), "warn");
      } finally {
        setIndexingShelf(null);
        setProgress(null);
      }
    },
    [indexingShelf, notify, refresh],
  );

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
      await bridgeRemoveShelf(id);
      if (shelfFilter === id) setShelfFilter(null);
      if (openCard?.shelf_id === id) setOpenCard(null);
      await refresh();
      notify(`Removed “${shelf?.name ?? "shelf"}”`, "Your files were not touched.");
    },
    [openCard, refresh, shelfFilter, state, notify],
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
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setView("search");
      } else if (e.key === "Escape") {
        if (paletteOpen) setPaletteOpen(false);
        else if (openCard) setOpenCard(null);
        else if (query) setQuery("");
      } else if (view === "search" && hits.length && !paletteOpen && document.activeElement?.tagName === "INPUT") {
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
  }, [paletteOpen, openCard, query, view, hits, selected, openHit]);

  const go = (v: View) => {
    setView(v);
    if (v !== "search") setOpenCard(null);
  };

  const activeShelf = state?.shelves.find((s) => s.id === shelfFilter) ?? null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <TitleBar crumb={CRUMB[view]} indexing={indexingShelf !== null} onPalette={() => setPaletteOpen(true)} />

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
              <div className="index-strip">
                <motion.span
                  className="index-bar"
                  animate={{ width: progress && progress.seen > 0 ? `${Math.min(96, 8 + progress.seen / 2)}%` : "18%" }}
                  transition={{ type: "tween", duration: 0.4 }}
                />
                <span className="index-text">
                  Reading shelf… {progress?.indexed ?? 0} files
                  <span className="index-file mono">{progress?.current ? basename(progress.current) : ""}</span>
                </span>
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={view}
                className="view-wrap"
                variants={viewVariants}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                {view === "library" && (
                  <LibraryView
                    state={state}
                    loading={!state}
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
                {view === "settings" && (
                  <SettingsView
                    stats={state?.stats ?? null}
                    shelves={state?.shelves ?? []}
                    onAddShelf={() => setDialogOpen(true)}
                    onRemoveShelf={removeShelf}
                    onIndexShelf={startIndex}
                    indexingShelf={indexingShelf}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>

          <Inspector
            card={openCard}
            detail={detail}
            loading={detailLoading}
            onClose={() => setOpenCard(null)}
            onOpen={(c) => openPath(c.path).catch(() => notify("Could not open that file", c.path, "warn"))}
            onReveal={(c) => revealPath(c.path).catch(() => notify("Could not reveal that file", c.path, "warn"))}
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
