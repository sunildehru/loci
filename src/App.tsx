import { useCallback, useEffect, useRef, useState } from "react";
import { brand } from "./brand";
import { api, isDesktop } from "./lib/bridge";
import type {
  Card,
  CardDetail,
  Hit,
  IndexProgress,
  LibraryState,
  Shelf,
} from "./lib/types";
import { CardPanel } from "./components/CardPanel";
import { ShelfDialog } from "./components/ShelfDialog";
import { Sidebar, type View } from "./components/Sidebar";
import { SearchIcon } from "./components/Icons";
import { LibraryView } from "./views/LibraryView";
import { SearchView } from "./views/SearchView";
import { SettingsView } from "./views/SettingsView";

export default function App() {
  const [library, setLibrary] = useState<LibraryState | null>(null);
  const [view, setView] = useState<View>("library");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);
  const [searching, setSearching] = useState(false);
  const [detail, setDetail] = useState<CardDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busyShelf, setBusyShelf] = useState<number | null>(null);
  const [progress, setProgress] = useState<IndexProgress | null>(null);
  const [dialog, setDialog] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [activeShelf, setActiveShelf] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      setLibrary(await api.libraryState());
    } catch (e) {
      setToast(String(e));
    }
  }, []);

  const flash = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => {
    void refresh();
    let unlisten: (() => void) | undefined;
    api.onIndexProgress((p) => setProgress(p)).then((fn) => (unlisten = fn));
    return () => unlisten?.();
  }, [refresh]);

  // Debounced search.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const results = await api.search(q);
        setHits(results);
        setActive(0);
      } catch (e) {
        flash(String(e));
      } finally {
        setSearching(false);
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [query, flash]);

  const openCard = useCallback(async (id: number) => {
    setDetailLoading(true);
    setDetail(null);
    try {
      setDetail(await api.getCard(id));
    } catch (e) {
      flash(String(e));
    } finally {
      setDetailLoading(false);
    }
  }, [flash]);

  const openRecent = (card: Card) => void openCard(card.id);

  const runIndex = useCallback(
    async (shelf: Shelf) => {
      if (!isDesktop) {
        flash("Indexing runs in the desktop app — this is the browser preview.");
        return;
      }
      setBusyShelf(shelf.id);
      setProgress({ seen: 0, indexed: 0, skipped: 0, current: "" });
      try {
        const out = await api.indexShelf(shelf.id);
        flash(
          out.cancelled
            ? "Stopped."
            : `Read ${out.indexed + out.updated} cards · skipped ${out.skipped} · removed ${out.removed} · ${Math.round(
                out.duration_ms / 1000,
              )}s`,
        );
      } catch (e) {
        flash(String(e));
      } finally {
        setBusyShelf(null);
        setProgress(null);
        void refresh();
      }
    },
    [flash, refresh],
  );

  const createShelf = async (name: string, path: string) => {
    await api.addShelf(name, path);
    setDialog(false);
    await refresh();
    flash(`Shelf “${name}” added. Press Read to index it.`);
  };

  // Global keyboard handling.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }
      if (e.key === "Escape") {
        if (detail) {
          setDetail(null);
        } else if (query) {
          setQuery("");
        }
        return;
      }
      if (view !== "search" || hits.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((i) => Math.min(i + 1, hits.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        void openCard(hits[active].card_id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, query, view, hits, active, openCard]);

  const onChangeQuery = (value: string) => {
    setQuery(value);
    setView(value.trim() ? "search" : "library");
  };

  const filteredRecent =
    activeShelf && library
      ? {
          ...library,
          shelves: library.shelves.filter((s) => s.id === activeShelf),
          recent: library.recent.filter((c) => c.shelf_id === activeShelf),
        }
      : library;

  return (
    <div className="app">
      <Sidebar
        view={view}
        shelves={library?.shelves ?? []}
        activeShelf={activeShelf}
        onView={(v) => {
          setView(v);
          setDetail(null);
          if (v !== "search") setActiveShelf(null);
        }}
        onShelf={(id) => {
          setActiveShelf(id);
          setView("library");
        }}
        onAddShelf={() => setDialog(true)}
      />

      <main className={`main ${(detail || detailLoading) && view !== "settings" ? "main--split" : ""}`}>
        <div className="topbar">
          <div className="search">
            <SearchIcon size={16} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => onChangeQuery(e.target.value)}
              placeholder={brand.strings.searchPlaceholder}
              aria-label="Search your library"
              spellCheck={false}
            />
            <span className="kbd">{navigator.platform.includes("Mac") ? "⌘K" : "Ctrl K"}</span>
          </div>
        </div>

        {view === "library" && (
          <LibraryView
            state={filteredRecent}
            progress={progress}
            busyShelf={busyShelf}
            onAddShelf={() => setDialog(true)}
            onIndex={runIndex}
            onOpenCard={openRecent}
          />
        )}
        {view === "search" && (
          <SearchView
            query={query}
            hits={hits}
            active={active}
            loading={searching}
            onActive={setActive}
            onOpen={(hit) => void openCard(hit.card_id)}
          />
        )}
        {view === "settings" && <SettingsView state={library} />}

        {detail !== null || detailLoading ? (
          <CardPanel detail={detail} loading={detailLoading} onClose={() => setDetail(null)} />
        ) : null}

        {toast && (
          <div
            className="fade-in"
            style={{
              position: "absolute",
              bottom: 22,
              left: "50%",
              transform: "translateX(-50%)",
              background: "var(--ink)",
              color: "var(--parchment)",
              padding: "10px 16px",
              borderRadius: 8,
              fontSize: 13,
              boxShadow: "var(--shadow-md)",
              maxWidth: 560,
            }}
          >
            {toast}
          </div>
        )}
      </main>

      {dialog && (
        <ShelfDialog onCancel={() => setDialog(false)} onCreate={createShelf} />
      )}
    </div>
  );
}
