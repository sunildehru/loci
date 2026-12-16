// Home: one field to find or ask, one line of status, and the library itself.
import { useEffect, useState } from "react";
import { modelStatus } from "../lib/bridge";
import { nextStep } from "../lib/dashboard";
import { relative } from "../lib/format";
import { locale, t, tn } from "../lib/i18n";
import type { Card, LibraryState, ModelStatus } from "../lib/types";
import { LibraryWall, WALL_TABS, type WallTab } from "../components/LibraryWall";
import { EmptyState } from "../components/Feedback";
import { BRAND } from "../brand";
import "../styles/home.css";

/** A question reads like one: it ends with "?" or starts with a question word. */
export function looksLikeQuestion(text: string): boolean {
  const s = text.trim().toLowerCase();
  return s.endsWith("?") || /^(who|what|when|where|why|how|which|is|are|did|does|do|can|qué|cuándo|dónde|quién|cómo|por qué|cuál)\b/.test(s);
}

export function HomeView({ state, activeShelf, onOpenCard, onPeek, onSearch, onAsk, onSettings, onAddShelf }: {
  state: LibraryState | null;
  activeShelf: number | null;
  onOpenCard: (c: Card) => void;
  onPeek?: (c: Card) => void;
  onSearch: (q: string) => void;
  onAsk: (q: string) => void;
  onSettings: () => void;
  onAddShelf: () => void;
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<WallTab>("everything");
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const stats = state?.stats;
  useEffect(() => { modelStatus().then(setStatus).catch(() => {}); }, [stats?.cards, stats?.chunks]);
  const shelf = state?.shelves.find(s => s.id === activeShelf) ?? null;
  const step = stats ? nextStep(status, stats.by_kind.image ?? 0) : null;

  const submit = () => {
    const q = query.trim();
    if (!q) return;
    if (looksLikeQuestion(q)) onAsk(q); else onSearch(q);
  };

  if (state && state.shelves.length === 0) {
    return (
      <div className="view home">
        <EmptyState art="shelf" title={t("lib.emptyTitle")} body={t("lib.emptyBody", { app: BRAND.name })}
          action={<button className="btn primary" onClick={onAddShelf}>{t("shelves.add")}</button>} />
      </div>
    );
  }

  return (
    <div className="view home">
      <header className="home-head">
        <form className="home-find" role="search" onSubmit={e => { e.preventDefault(); submit(); }}>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder={shelf ? t("home.findIn", { shelf: shelf.name }) : t("home.find")}
            aria-label={t("home.findLabel")} autoComplete="off" spellCheck={false} />
          {query.trim() && (
            <span className="home-find-hint">{looksLikeQuestion(query) ? t("home.enterAsk") : t("home.enterSearch")}</span>
          )}
        </form>
        <nav className="home-tabs" aria-label={t("home.tabs")}>
          {WALL_TABS.map(([id, key]) => (
            <button key={id} className={tab === id ? "on" : ""} aria-pressed={tab === id} onClick={() => setTab(id)}>{t(key)}</button>
          ))}
        </nav>
      </header>

      {stats && (
        <p className="home-status">
          <span>{shelf ? `${shelf.name} · ${tn("count.files", shelf.cards)}` : t(stats.shelves === 1 ? "home.statusOne" : "home.status", { files: stats.cards.toLocaleString(locale()), shelves: stats.shelves })}</span>
          <span>{t("home.read", { when: relative(stats.last_indexed) })}</span>
          {step && (
            <button className="home-next" onClick={onSettings}>
              {step.kind === "embed-photos" ? tn("count.unlookedPhotos", step.n) : step.kind === "embed-passages" ? tn("count.unmeantPassages", step.n) : t("home.meaningOff")}
              <b>{t("home.fix")}</b>
            </button>
          )}
        </p>
      )}

      <LibraryWall shelves={state?.shelves ?? []} activeShelf={activeShelf} revision={state} tab={tab} onOpen={onOpenCard} onPeek={onPeek} />
    </div>
  );
}
