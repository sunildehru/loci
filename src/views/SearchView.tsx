import { Fragment } from "react";
import { brand } from "../brand";
import type { Hit } from "../lib/types";

interface SearchViewProps {
  query: string;
  hits: Hit[];
  active: number;
  loading: boolean;
  onActive: (index: number) => void;
  onOpen: (hit: Hit) => void;
}

/** The core returns snippets wrapped in guillemets; render them as highlights. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/(«[^»]*»)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("«") && part.endsWith("»") ? (
          <span key={i} className="hl">
            {part.slice(1, -1)}
          </span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

export function SearchView({ query, hits, active, loading, onActive, onOpen }: SearchViewProps) {
  if (!query.trim()) {
    return (
      <div className="view">
        <div className="empty">
          <h2>Ask the library</h2>
          <p>
            Type a phrase, a filename, or the half-memory of something you read. Press ⌘K from
            anywhere to start.
          </p>
        </div>
      </div>
    );
  }

  if (loading && hits.length === 0) {
    return (
      <div className="view">
        <div className="progress" style={{ maxWidth: 240 }}>
          <div className="progress__bar" />
        </div>
      </div>
    );
  }

  if (hits.length === 0) {
    return (
      <div className="view">
        <div className="empty">
          <h2>{brand.strings.noResults}</h2>
          <p>
            Nothing indexed contains “{query}”. Try fewer words, or add the folder this lives in as
            a shelf.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="view fade-in">
      <div className="section-head">
        <h2>
          {hits.length} {hits.length === 1 ? "card" : "cards"} for “{query}”
        </h2>
        <span style={{ fontSize: 12, color: "var(--stone)" }}>↑ ↓ to move · ↵ to open</span>
      </div>
      <div className="results">
        {hits.map((hit, i) => (
          <button
            key={`${hit.card_id}-${hit.chunk_id}`}
            className={`result ${i === active ? "result--active" : ""}`}
            onMouseEnter={() => onActive(i)}
            onClick={() => onOpen(hit)}
          >
            <div className="result__top">
              <span className="result__title">{hit.title}</span>
              <span className="chip">{hit.shelf_name}</span>
              <span className="chip" style={{ background: "transparent", color: "var(--stone)" }}>
                {hit.ext || "file"}
              </span>
            </div>
            <div className="result__path">{hit.path}</div>
            <div className="result__snippet">
              <Snippet text={hit.snippet} />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
