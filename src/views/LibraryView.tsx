import { brand } from "../brand";
import { formatBytes, relativeTime } from "../lib/bridge";
import type { Card, IndexProgress, LibraryState, Shelf } from "../lib/types";
import { PlusIcon, RefreshIcon } from "../components/Icons";

interface LibraryViewProps {
  state: LibraryState | null;
  progress: IndexProgress | null;
  busyShelf: number | null;
  onAddShelf: () => void;
  onIndex: (shelf: Shelf) => void;
  onOpenCard: (card: Card) => void;
}

export function LibraryView({
  state,
  progress,
  busyShelf,
  onAddShelf,
  onIndex,
  onOpenCard,
}: LibraryViewProps) {
  if (!state) {
    return (
      <div className="view">
        <div className="progress">
          <div className="progress__bar" />
        </div>
      </div>
    );
  }

  if (state.shelves.length === 0) {
    return (
      <div className="view">
        <div className="empty fade-in">
          <h2>{brand.strings.emptyLibraryTitle}</h2>
          <p>{brand.strings.emptyLibraryBody}</p>
          <button className="btn" onClick={onAddShelf}>
            <PlusIcon size={15} />
            {brand.strings.addShelf}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="view view--narrow fade-in">
      <div className="hero">
        <h1>Your library</h1>
        <p>
          Everything you have read, saved, written and coded — indexed on this machine and
          searchable by meaning.
        </p>
      </div>

      <div className="stats">
        <div>
          <div className="stat__num">{state.stats.cards.toLocaleString()}</div>
          <div className="stat__label">Cards</div>
        </div>
        <div>
          <div className="stat__num">{state.stats.chunks.toLocaleString()}</div>
          <div className="stat__label">Passages</div>
        </div>
        <div>
          <div className="stat__num">{formatBytes(state.stats.bytes)}</div>
          <div className="stat__label">On disk</div>
        </div>
        <div>
          <div className="stat__num" style={{ fontSize: 22, paddingTop: 8 }}>
            {relativeTime(state.stats.last_indexed)}
          </div>
          <div className="stat__label">Last read</div>
        </div>
      </div>

      <div className="section-head">
        <h2>Shelves</h2>
        <button className="btn btn--ghost" onClick={onAddShelf} style={{ padding: "6px 12px" }}>
          <PlusIcon size={14} />
          Add a shelf
        </button>
      </div>

      <div className="rows">
        {state.shelves.map((s) => (
          <div key={s.id} className="row" style={{ gridTemplateColumns: "34px minmax(0,1fr) auto" }}>
            <div className="row__tab" aria-hidden />
            <div style={{ minWidth: 0 }}>
              <div className="row__title">{s.name}</div>
              <div className="row__meta">
                {s.path} · {s.cards} cards · read {relativeTime(s.indexed_at)}
              </div>
              {busyShelf === s.id && (
                <div className="progress" style={{ marginTop: 8, maxWidth: 320 }}>
                  <div className="progress__bar" />
                </div>
              )}
            </div>
            <button
              className="btn btn--ghost"
              style={{ padding: "6px 12px" }}
              onClick={() => onIndex(s)}
              disabled={busyShelf === s.id}
            >
              <RefreshIcon size={14} />
              {busyShelf === s.id ? "Reading…" : "Read"}
            </button>
          </div>
        ))}
      </div>

      {progress && (
        <div className="banner" style={{ marginTop: 18 }}>
          {brand.strings.indexing} {progress.indexed} indexed · {progress.skipped} skipped
          {progress.current && <span style={{ color: "var(--stone)" }}> — {progress.current}</span>}
        </div>
      )}

      {state.recent.length > 0 && (
        <>
          <div className="section-head" style={{ marginTop: 34 }}>
            <h2>Recently added</h2>
          </div>
          <div className="rows">
            {state.recent.map((c) => (
              <button key={c.id} className="row" onClick={() => onOpenCard(c)}>
                <div className="row__tab" aria-hidden />
                <div style={{ minWidth: 0 }}>
                  <div className="row__title">{c.title}</div>
                  <div className="row__meta">{c.path}</div>
                  <div className="row__excerpt">{c.excerpt}</div>
                </div>
                <span className="chip">{c.ext || "file"}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
