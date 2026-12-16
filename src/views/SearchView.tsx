import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { isDesktop, platform } from "../lib/bridge";
import { searchKey, type SavedSearch } from "../lib/savedSearch";
import { Mark } from "../components/Bits";
import { EmptyState } from "../components/Feedback";
import { Icon } from "../components/Icons";
import { KindIcon } from "../components/KindIcon";
import { homeShort } from "../lib/format";
import { listStagger, rowIn } from "../lib/motion";
import { KIND_LABEL, KINDS, type Hit, type Kind, type Stats, type Shelf } from "../lib/types";
import type { SearchResult } from "../lib/bridge";
import "../styles/search-understanding.css";
import { t, tn, type MessageKey } from "../lib/i18n";
import { callNumber, clothFor } from "../lib/binding";
import type { CSSProperties } from "react";
import { CHANNEL_LABEL, describe, removeChip } from "../lib/queryChips";
import { SearchPreview } from "../components/SearchPreview";
import type { Notify } from "../state/useToasts";
import "../styles/search-preview.css";

// Hints are catalog keys, read while rendering.
const SYNTAX: [string, MessageKey][] = [
  ['"exact phrase"', "syntax.phrase"],
  ["-word", "syntax.exclude"],
  ["kind:pdf", "syntax.kind"],
  ["ext:md", "syntax.ext"],
  ["shelf:work", "syntax.shelf"],
  ["tag:receipts", "syntax.tag"],
  ["after:2024-03", "syntax.after"],
  ["year:2023", "syntax.year"],
  ["size:>5mb", "syntax.size"],
  ["has:gps", "syntax.has"],
];

const suggestions = ["skyline", "whiteboard", "attention", "battery storage"];

export function SearchView({
  query, focusRequest, saved, shelfId, shelves, onRecall, onSave, onForget, onShelf,
  onQuery,
  hits,
  searching,
  kindFilter,
  onKind,
  stats,
  activeShelfName,
  selected,
  onSelect,
  onOpen,
  onPeek,
  result,
  notify,
}: {
  query: string;
  focusRequest: number;
  saved: SavedSearch[];
  shelfId: number | null;
  shelves: Shelf[];
  onRecall: (recipe: SavedSearch) => void;
  onSave: (recipe: SavedSearch) => void;
  onForget: (recipe: SavedSearch) => void;
  onShelf: (id: number | null) => void;
  onQuery: (q: string) => void;
  hits: Hit[];
  searching: boolean;
  kindFilter: Kind | null;
  onKind: (k: Kind | null) => void;
  stats: Stats | null;
  activeShelfName: string | null;
  selected: number | null;
  onSelect: (cardId: number) => void;
  onOpen: (hit: Hit) => void;
  onPeek?: (hit: Hit) => void;
  result?: SearchResult | null;
  /** For the preview's confirmations (path copied). */
  notify?: Notify;
}) {
  const selectedHit = hits.find(h => h.card_id === selected) ?? null;
  const terms = result?.query ? [...result.query.terms, ...result.query.phrases] : [];
  const input = useRef<HTMLInputElement>(null);
  const [showSyntax, setShowSyntax] = useState(false);
  const chips = result && query.trim() ? describe(result.query) : [];
  const top = Math.max(0.0001, ...hits.map(h => h.score));
  const insert = (token: string) => {
    onQuery(`${query.trim()} ${token}`.trim());
    input.current?.focus();
  };
  useEffect(() => {
    input.current?.focus();
  }, [focusRequest]);

  const recipe = {query:query.trim(), shelfId, kind:kindFilter};
  const isSaved = saved.some(s => searchKey(s) === searchKey(recipe));
  const kinds = KINDS.filter((k) => (stats?.by_kind[k] ?? 0) > 0);

  return (
    <div className="view search-view">
      <header className="search-head">
        <motion.h1 initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          {t("nav.search")}
        </motion.h1>
        <motion.p className="lede" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.05 }}>
          {t("search.lede")}
          {activeShelfName ? ` ${t("search.inside", { shelf: activeShelfName })}` : ""}
        </motion.p>
      </header>

      <motion.div
        className="search-field"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.06, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      >
        <Icon name="search" size={20} />
        <input
          ref={input}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={t("wf.queryPlaceholder")}
          maxLength={1000}
          spellCheck={false}
          aria-label={t("palette.search")}
        />
        {query && (
          <button className="search-clear" onClick={() => onQuery("")} aria-label={t("search.clear")}>
            <Icon name="close" size={15} />
          </button>
        )}
        <button className={`syntax-toggle ${showSyntax ? "on" : ""}`} onClick={() => setShowSyntax(v => !v)}
          aria-expanded={showSyntax} aria-controls="search-syntax" title={t("search.syntax")}>
          <Icon name="info" size={15} />
        </button>
        <span className="search-hint">{t("search.commandsHint", { combo: platform() === "mac" ? "⌘K" : "Ctrl+K" })}</span>
      </motion.div>

      <AnimatePresence initial={false}>
        {showSyntax && (
          <motion.div id="search-syntax" className="syntax-card" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
            <div className="syntax-grid">
              {SYNTAX.map(([token, hint]) => (
                <button key={token} className="syntax-row" onClick={() => insert(token)}>
                  <code>{token}</code><span>{t(hint)}</span>
                </button>
              ))}
            </div>
            <p className="syntax-foot">{t("search.syntaxFoot")}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {(chips.length > 0 || result?.suggestion || result?.relaxed) && (
        <div className="understood" aria-live="polite">
          {chips.length > 0 && <span className="understood-label">{t("search.showing")}</span>}
          {chips.map(c => (
            <span key={c.key} className={`qchip qchip-${c.tone}`}>
              {c.label}
              <button aria-label={t("search.remove", { label: c.label })} onClick={() => onQuery(removeChip(query, c))}><Icon name="close" size={11} /></button>
            </span>
          ))}
          {result?.suggestion && (
            <span className="did-you-mean">{t("search.didYouMean")} <button onClick={() => onQuery(result.suggestion!)}>{result.suggestion}</button>?</span>
          )}
          {result?.relaxed && <span className="relaxed-note">{t("search.relaxed")}</span>}
        </div>
      )}

      <div className="search-tools">
        <label className="scope-tool"><Icon name="folder" size={14}/><select aria-label={t("search.shelf")} value={shelfId ?? ""} onChange={e => onShelf(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{t("search.allShelves")}</option>{shelves.map(sh => <option value={sh.id} key={sh.id}>{sh.name}</option>)}
        </select></label>
        {recipe.query && <button className={`save-query ${isSaved ? 'is-saved' : ''}`} aria-pressed={isSaved} onClick={() => onSave(recipe)}><Icon name={isSaved ? "check" : "plus"} size={14}/>{isSaved ? t("search.saved") : t("search.save")}</button>}
      </div>
      <div className="filters" role="group" aria-label={t("search.filterKind")}>
        <button
          className={`filter ${kindFilter === null ? "active" : ""}`}
          onClick={() => onKind(null)}
          aria-pressed={kindFilter === null}
        >
          {kindFilter === null && <motion.span layoutId="filter-pill" className="filter-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          <span>{t("search.all")}</span>
          <span className="filter-count">{stats?.cards ?? 0}</span>
        </button>
        {kinds.map((k) => (
          <button
            key={k}
            className={`filter ${kindFilter === k ? "active" : ""}`}
            onClick={() => onKind(k)}
              aria-pressed={kindFilter === k}
          >
            {kindFilter === k && <motion.span layoutId="filter-pill" className="filter-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <span className={`filter-dot kd-${k}`} />
            <span>{KIND_LABEL[k]}</span>
            <span className="filter-count">{stats?.by_kind[k]}</span>
          </button>
        ))}
      </div>

      <div className="results-head">
        <span className="results-note" role="status" aria-live="polite">
          {query
            ? searching
              ? t("search.searching")
              : t(hits.length === 1 ? "search.result" : "search.results", { n: hits.length })
            : t("search.start")}
        </span>
        {query && !searching && hits.length > 0 && (
          <span className="results-hint"><Icon name="arrow-up" size={12} /><Icon name="arrow-down" size={12} /> {t("search.toMove")} · <span className="kbd-inline">↵</span> {t("search.toOpen")}</span>
        )}
      </div>

      <div className="results">
        <AnimatePresence mode="popLayout">
          {searching && query && (
            <motion.div key="loading" className="results-loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {Array.from({ length: 4 }).map((_, i) => (
                <div className="result-skeleton" key={i}>
                  <div className="skeleton" style={{ width: 42, height: 42, borderRadius: 10 }} />
                  <div className="skeleton-stack" style={{ flex: 1 }}>
                    <div className="skeleton" style={{ width: `${50 + i * 8}%` }} />
                    <div className="skeleton" style={{ width: `${70 - i * 6}%`, height: 8 }} />
                  </div>
                </div>
              ))}
            </motion.div>
          )}

          {!searching && query && hits.length === 0 && (
            <EmptyState
              key="empty"
              art="drawer"
              title={t("search.emptyTitle")}
              body={t("search.emptyBody")}
              action={!isDesktop && (
                <div className="suggestions">
                  {suggestions.map((s) => (
                    <button key={s} className="suggestion" onClick={() => onQuery(s)}>{s}</button>
                  ))}
                </div>
              )}
            />
          )}

          {!query && (
            <motion.div key="start" className="search-start" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              {saved.length > 0 && <section className="saved-list" aria-label={t("search.savedList")}><p>{t("search.savedList")}</p>
                {saved.map(s => <div className="saved-query-row" key={searchKey(s)}>
                  <button className="recall-query" onClick={() => onRecall(s)}><Icon name="search" size={14}/><strong>{s.query}</strong><small>{s.shelfId === null ? t("search.allShelves") : shelves.find(sh => sh.id === s.shelfId)?.name ?? t("search.removedShelf")} · {s.kind ? KIND_LABEL[s.kind] : t("wf.allKinds")}</small></button>
                  <button className="icon-btn" aria-label={t("search.forgetSaved", { query: s.query })} onClick={() => onForget(s)}><Icon name="close" size={13}/></button>
                </div>)}
              </section>}
              {!isDesktop && <><p>{t("search.trySample")}</p>
              <div className="suggestions">
                {suggestions.map((s, i) => (
                  <motion.button
                    key={s}
                    className="suggestion"
                    onClick={() => onQuery(s)}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 + i * 0.06 }}
                  >
                    <Icon name="search" size={13} /> {s}
                  </motion.button>
                ))}
              </div></>}
              {isDesktop && !saved.length && <p>{t("search.typeHint")}</p>}
            </motion.div>
          )}

          {!searching && hits.length > 0 && (
            <div key="list" className="results-split">
            <motion.div className="result-list" initial="initial" animate="animate" variants={listStagger}>
              {hits.map((h) => (
                <ResultRow
                  key={h.card_id}
                  hit={h}
                  strength={h.score / top}
                  selected={selected === h.card_id}
                  onSelect={() => onSelect(h.card_id)}
                  onOpen={() => onOpen(h)}
                />
              ))}
            </motion.div>
            {selectedHit && notify && (
              <SearchPreview hit={selectedHit} terms={terms} notify={notify} onInspect={() => onOpen(selectedHit)} onPeek={onPeek && (() => onPeek(selectedHit))} />
            )}
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function ResultRow({
  hit,
  strength,
  selected,
  onSelect,
  onOpen,
}: {
  hit: Hit;
  /** This hit's score relative to the best one in the list (0-1). */
  strength: number;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
}) {
  return (
    <motion.button
      className={`result ${selected ? "selected" : ""}`}
      style={{ "--cloth": clothFor(hit.shelf_id) } as CSSProperties}
      variants={rowIn}
      onClick={onSelect}
      onDoubleClick={onOpen}
    >
      {selected && (
        <motion.span
          layoutId="result-active"
          className="result-active"
          transition={{ type: "spring", stiffness: 480, damping: 38 }}
        />
      )}
      <KindIcon kind={hit.kind} path={hit.path} size={42} thumb />
      <span className="result-text">
        <span className="result-top">
          <span className="result-title">{hit.title}</span>
          {(hit.channels ?? []).filter(c => CHANNEL_LABEL[c]).map(c => (
            <span key={c} className={`result-tag channel ch-${c}${c === "visual" ? " visual" : ""}`} title={t("search.foundBy", { channel: CHANNEL_LABEL[c].toLowerCase() })}>
              <Icon name={c === "visual" ? "image" : c === "semantic" ? "sparkle" : "sort"} size={10} /> {CHANNEL_LABEL[c]}
            </span>
          ))}
          {hit.snippet.startsWith("Visually similar") && !(hit.channels ?? []).includes("visual") && (
            <span className="result-tag visual"><Icon name="sparkle" size={10} /> {t("search.visualTag")}</span>
          )}
          <span className="result-tag">{hit.ext.toUpperCase()}</span>
        </span>
        <span className="result-snippet"><Mark text={hit.snippet} /></span>
        <span className="result-meta">
          <span>{hit.shelf_name}</span>
          <span className="dot-sep">·</span>
          <span className="mono">{homeShort(hit.path)}</span>
          {hit.more_passages > 0 && (
            <>
              <span className="dot-sep">·</span>
              <span className="result-more">{tn("count.morePassages", hit.more_passages)}</span>
            </>
          )}
        </span>
      </span>
      <span className="result-side">
        <span className="call-no" title={t("search.callNo")}>{callNumber(hit.shelf_name, hit.kind, hit.card_id)}</span>
        <span className="score-track"><span className="score-fill" style={{ width: `${Math.round(Math.min(100, Math.max(10, strength * 100)))}%` }} /></span>
        <Icon name="chevron-right" size={14} />
      </span>
    </motion.button>
  );
}
