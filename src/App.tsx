import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CommandPalette } from "./components/CommandPalette";
import { Toast } from "./components/Feedback";
import { Inspector } from "./components/Inspector";
import { ShelfDialog } from "./components/ShelfDialog";
import { Sidebar, type View } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { QuickLook, type Peek } from "./components/QuickLook";
import { Welcome, WELCOMED_KEY } from "./components/Welcome";
import { collections as listCollections, duplicates, forgetCard, onFileDrop, onQuickSearch, onWatchFinished, openCard as openCardFile, revealCard as revealCardFile, setTrayLabels } from "./lib/bridge";
import { basename } from "./lib/format";
import { turnDirection, viewVariants } from "./lib/motion";
import { decodeSaved, searchKey, toggleSaved, SAVED_KEY, type SavedSearch } from "./lib/savedSearch";
import { useTheme } from "./lib/theme";
import { libraryStorage } from "./lib/libraryStorage";
import { t, useLocale } from "./lib/i18n";
import { BRAND } from "./brand";
import { useIndexing } from "./state/useIndexing";
import { useInspector } from "./state/useInspector";
import { useLibrary } from "./state/useLibrary";
import { useSearch } from "./state/useSearch";
import { useToasts } from "./state/useToasts";
import { AskView } from "./views/AskView";
import { CollectionsView } from "./views/CollectionsView";
import { HomeView } from "./views/HomeView";
import { SearchView } from "./views/SearchView";
import { TidyView } from "./views/TidyView";
import { TimelineView } from "./views/TimelineView";
import { SettingsView } from "./views/SettingsView";
import { WorkflowsView } from "./views/WorkflowsView";

// Read at render time so a locale change applies without a reload.
const crumbFor = (view: View) => t(`nav.${view}`);

export default function App() {
  const themeState = useTheme();
  // A language change re-renders from here down; views keep their state.
  const lang = useLocale();
  useEffect(() => {
    void setTrayLabels({ open: t("tray.open", { app: BRAND.name }), search: t("tray.search"), quit: t("tray.quit") }).catch(() => {});
  }, [lang]);
  const { toast, notify, dismiss } = useToasts();
  const library = useLibrary(notify);
  const { state, loadFailed, refresh, shelfFilter, setShelfFilter, activeShelf } = library;
  const inspector = useInspector(notify);
  const openCard = inspector.openCard;
  const closeDetail = inspector.close;

  const [view, setViewState] = useState<View>("library");
  // Which way the page turns: forward down the sidebar, back up it.
  const [turn, setTurn] = useState<1 | -1>(1);
  const setView = useCallback((next: View | ((v: View) => View)) => {
    setViewState(prev => {
      const to = typeof next === "function" ? next(prev) : next;
      if (to !== prev) setTurn(turnDirection(prev, to));
      return to;
    });
  }, []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [visited, setVisited] = useState({ workflows: false, settings: false });
  const [focusRequest, setFocusRequest] = useState(0);
  const [welcome, setWelcome] = useState(false);
  const [askRequest, setAskRequest] = useState<{ question: string; nonce: number } | null>(null);
  const [saved, setSaved] = useState<SavedSearch[]>(() => {
    try { return decodeSaved(libraryStorage()?.getItem(SAVED_KEY) ?? null); } catch { return []; }
  });

  const indexing = useIndexing(refresh, notify, workflowBusy || settingsBusy);
  const search = useSearch(view === "search", shelfFilter, notify, state);
  // Words the search matched, marked in the inspector while Search is open.
  const searchQuery = search.result?.query;
  // In Ask, the sentences quoted from the source being read.
  const [askQuoted, setAskQuoted] = useState<string[]>([]);
  const highlightTerms = useMemo(
    () => (view === "search" && searchQuery ? [...searchQuery.terms, ...searchQuery.phrases] : view === "ask" ? askQuoted : []),
    [view, searchQuery, askQuoted],
  );
  const { query, hits, searching, selected } = search;

  const saveSearches = (next: SavedSearch[]) => {
    const store = libraryStorage();
    try { if (!store) throw new Error("no storage"); store.setItem(SAVED_KEY, JSON.stringify(next)); setSaved(next); }
    catch { notify(t("toast.searchNotSaved"), t("toast.noStorage"), "warn"); }
  };
  const recallSearch = (s: SavedSearch) => {
    if (s.shelfId !== null && !state?.shelves.some(sh => sh.id === s.shelfId)) {
      notify(t("toast.shelfGone"), t("toast.shelfGoneHint"), "warn");
      return;
    }
    closeDetail(); search.setQuery(s.query); search.setKind(s.kind); setShelfFilter(s.shelfId); setFocusRequest(n => n + 1);
  };

  const addShelf = useCallback(async (name: string, path: string) => {
    const created = await library.addShelf(name, path);
    notify(t("toast.shelfAdded", { name }), t("toast.readingFolder"));
    if (created) indexing.start(created.id);
  }, [library, notify, indexing]);

  const removeShelf = useCallback(async (id: number) => {
    const shelf = state?.shelves.find(s => s.id === id);
    if (!(await library.removeShelf(id))) return;
    if (openCard?.shelf_id === id) closeDetail();
    notify(t("toast.shelfRemoved", { name: shelf?.name ?? "" }), t("toast.filesUntouched"));
  }, [closeDetail, library, openCard, state, notify]);

  // Drag a folder onto the window to shelve it.
  useEffect(() => onFileDrop(paths => {
    const first = paths[0];
    if (!first) return;
    addShelf(basename(first), first).catch(e => notify(t("toast.addFailed"), String(e), "warn"));
  }), [addShelf, notify]);

  // First run: an empty library that has not seen the welcome yet.
  useEffect(() => {
    if (!state || state.shelves.length > 0) return;
    let seen = false;
    try { seen = localStorage.getItem(WELCOMED_KEY) === "1"; } catch { /* show it */ }
    if (!seen) setWelcome(true);
  }, [state]);

  // Counts beside Tidy and Collections: sets of copies to review, collections kept.
  // Read a moment after the library settles, so they never hold up the first paint.
  const [badges, setBadges] = useState<Partial<Record<View, number>>>({});
  const libraryCards = state?.stats.cards ?? 0;
  useEffect(() => {
    if (!libraryCards) { setBadges({}); return; }
    let live = true;
    const timer = window.setTimeout(() => {
      Promise.all([duplicates(null).catch(() => []), listCollections().catch(() => [])]).then(([groups, cols]) => {
        if (live) setBadges({ tidy: groups.length, collections: cols.length });
      });
    }, 1200);
    return () => { live = false; window.clearTimeout(timer); };
  }, [libraryCards, view]);

  // The OS-wide shortcut brings the window forward with the palette open.
  useEffect(() => onQuickSearch(() => setPaletteOpen(true)), []);
  // A watched shelf refreshed in the background: show the new state.
  useEffect(() => onWatchFinished(() => void refresh()), [refresh]);

  const [peek, setPeek] = useState<Peek | null>(null);
  const closePeek = useCallback(() => setPeek(null), []);

  // Global keyboard: palette, search focus, navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen || peek || e.isComposing) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(v => !v);
      } else if (mod && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setPaletteOpen(false); closeDetail(); setView("ask"); setFocusRequest(n => n + 1);
      } else if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setPaletteOpen(false); closeDetail(); setView("search"); setFocusRequest(n => n + 1);
      } else if (e.key === "Escape") {
        if (paletteOpen) setPaletteOpen(false);
        else if (openCard) closeDetail();
        else if (query) search.setQuery("");
      } else if (view === "search" && hits.length && !searching && !openCard && !paletteOpen && document.activeElement?.tagName === "INPUT") {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const i = hits.findIndex(h => h.card_id === selected);
          const next = e.key === "ArrowDown" ? Math.min(hits.length - 1, i + 1) : Math.max(0, i - 1);
          search.setSelected(hits[next].card_id);
        } else if (mod && e.key.toLowerCase() === "y" && selected) {
          // Quick Look; Space stays a space in the search field.
          e.preventDefault();
          setPeek({ id: selected });
        } else if (e.key === "Enter" && selected) {
          e.preventDefault();
          const hit = hits.find(h => h.card_id === selected);
          if (!hit) return;
          // Enter reads it here; with Ctrl/Cmd it opens in its own app, adding Shift shows its folder.
          if (mod && e.shiftKey) revealCardFile(hit.card_id).catch(() => notify(t("toast.revealFailed"), hit.path, "warn"));
          else if (mod) openCardFile(hit.card_id).catch(() => notify(t("toast.openFailed"), hit.path, "warn"));
          else inspector.openHit(hit);
        } else if (mod && e.shiftKey && e.key.toLowerCase() === "c" && selected) {
          e.preventDefault();
          const hit = hits.find(h => h.card_id === selected);
          if (hit) {
            navigator.clipboard.writeText(hit.path).then(
              () => notify(t("toast.pathCopied"), hit.path, "ok"),
              () => notify(t("toast.copyFailed"), hit.path, "warn"),
            );
          }
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialogOpen, peek, closeDetail, paletteOpen, openCard, query, searching, view, hits, selected, inspector, search, notify]);

  const go = (v: View) => {
    setView(v);
    closeDetail();
    if (v === "search" || v === "ask") setFocusRequest(n => n + 1);
    if (v === "settings" || v === "workflows") setVisited(prev => ({ ...prev, [v]: true }));
  };

  const { progress, indexingShelf } = indexing;

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <a className="skip-link" href="#main" onClick={e => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
        <TitleBar crumb={crumbFor(view)} indexing={indexingShelf !== null} onPalette={() => setPaletteOpen(true)}
          themePref={themeState.pref} theme={themeState.theme} onTheme={themeState.toggle} />

        <div className="app-body">
          <Sidebar
            view={view}
            shelves={state?.shelves ?? []}
            stats={state?.stats ?? null}
            activeShelf={shelfFilter}
            onView={go}
            onShelf={id => { setShelfFilter(id); go("library"); }}
            onAddShelf={() => setDialogOpen(true)}
            badges={badges}
          />

          <main id="main" tabIndex={-1} className={`main ${openCard ? "has-inspector" : ""}`} aria-label={crumbFor(view)}>
            {indexingShelf !== null && (
              <div className="run-banner" role="status">
                <span className="dot pulse" /> {t("app.scanning", { n: progress?.seen ?? 0 })}
                <span className="mono">{progress?.current ? basename(progress.current) : t("app.starting")}</span>
                <button onClick={indexing.cancel}>{t("app.stop")}</button>
              </div>
            )}
            {loadFailed && <button className="btn ghost load-retry" onClick={refresh}>{t("app.retry")}</button>}
            <AnimatePresence mode="popLayout" initial={false} custom={turn}>
              {(view === "library" || view === "search" || view === "ask" || view === "timeline" || view === "collections" || view === "tidy") && <motion.div key={view} className="view-wrap" custom={turn} variants={viewVariants} initial="initial" animate="animate" exit="exit">
                {view === "library" && (
                  <HomeView
                    state={state}
                    activeShelf={shelfFilter}
                    onOpenCard={c => inspector.openById(c.id, c)}
                    onPeek={c => setPeek({ id: c.id, card: c })}
                    onSearch={q => { search.setQuery(q); go("search"); }}
                    onAsk={q => { go("ask"); setAskRequest(r => ({ question: q, nonce: (r?.nonce ?? 0) + 1 })); }}
                    onSettings={() => go("settings")}
                    onAddShelf={() => setDialogOpen(true)}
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
                    onQuery={search.setQuery}
                    hits={hits}
                    searching={searching}
                    kindFilter={search.kind}
                    onKind={search.setKind}
                    stats={state?.stats ?? null}
                    activeShelfName={activeShelf?.name ?? null}
                    notify={notify}
                    selected={selected}
                    onSelect={search.setSelected}
                    onOpen={inspector.openHit}
                    onPeek={h => setPeek({ id: h.card_id })}
                    result={search.result}
                  />
                )}
                {view === "timeline" && (
                  <TimelineView shelfId={shelfFilter} shelfName={activeShelf?.name ?? null} revision={state}
                    notify={notify} onOpenCard={inspector.openById} />
                )}
                {view === "collections" && (
                  <CollectionsView revision={state} notify={notify} onOpenCard={inspector.openById} />
                )}
                {view === "tidy" && (
                  <TidyView shelfId={shelfFilter} shelfName={activeShelf?.name ?? null} revision={state}
                    notify={notify} onOpenCard={inspector.openById} />
                )}
                {view === "ask" && (
                  <AskView
                    focusRequest={focusRequest}
                    shelfId={shelfFilter}
                    shelfName={activeShelf?.name ?? null}
                    onOpenCard={(id, quoted) => { setAskQuoted(quoted); inspector.openById(id); }}
                    onSearch={q => { search.setQuery(q); go("search"); }}
                    handoff={askRequest}
                  />
                )}
              </motion.div>}
            </AnimatePresence>
            {visited.workflows && <div className="view-wrap" hidden={view !== "workflows"}>
              <WorkflowsView state={state} active={view === "workflows"} progress={progress} externalBusy={settingsBusy}
                onRefresh={refresh} onOpenCard={inspector.openById} onSettings={() => go("settings")} indexingShelf={indexingShelf}
                onRunShelf={indexing.runShelf} onCancelShelf={indexing.cancel} onBusyChange={setWorkflowBusy} />
            </div>}
            {visited.settings && <div className="view-wrap" hidden={view !== "settings"}>
              <SettingsView stats={state?.stats ?? null} shelves={state?.shelves ?? []} onAddShelf={() => setDialogOpen(true)}
                onRemoveShelf={removeShelf} onIndexShelf={indexing.start} indexingShelf={indexingShelf}
                active={view === "settings"} externalBusy={workflowBusy} onBusyChange={setSettingsBusy} onRefresh={refresh} notify={notify}
                themePref={themeState.pref} onTheme={themeState.choose} />
            </div>}
          </main>

          <Inspector
            card={openCard}
            detail={inspector.detail}
            loading={inspector.loading}
            onClose={closeDetail}
            onOpen={c => openCardFile(c.id).catch(() => notify(t("toast.openFailed"), c.path, "warn"))}
            onReveal={c => revealCardFile(c.id).catch(() => notify(t("toast.revealFailed"), c.path, "warn"))}
            onOpenCard={inspector.openById}
            onForget={async (c, exclude) => {
              try {
                await forgetCard(c.id, exclude);
                closeDetail();
                await refresh();
                notify(t("toast.forgot", { title: c.title }), exclude ? t("toast.forgotSkip") : t("toast.forgotOnce"));
              } catch (e) { notify(t("toast.forgetFailed"), String(e), "warn"); }
            }}
            highlightTerms={highlightTerms}
            notify={notify}
          />
        </div>

        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          shelves={state?.shelves ?? []}
          recent={state?.recent ?? []}
          onOpenCard={c => inspector.openById(c.id, c)}
          onView={go}
          onShelf={id => { setShelfFilter(id); go("library"); }}
          onAddShelf={() => setDialogOpen(true)}
          onSearch={q => { search.setQuery(q); go("search"); }}
          onAsk={q => { go("ask"); setAskRequest(r => ({ question: q, nonce: (r?.nonce ?? 0) + 1 })); }}
          onTheme={themeState.toggle}
          onWelcome={() => setWelcome(true)}
        />

        <Welcome open={welcome} onClose={() => setWelcome(false)}
          onAddShelf={() => setDialogOpen(true)} onSettings={() => go("settings")} />

        <ShelfDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSubmit={addShelf} />
        <QuickLook peek={peek} onClose={closePeek} onInspect={c => inspector.openById(c.id, c)} />
        <Toast toast={toast} onDone={dismiss} />
      </div>
    </MotionConfig>
  );
}
