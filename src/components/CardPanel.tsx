import { brand } from "../brand";
import { api, relativeTime } from "../lib/bridge";
import type { CardDetail } from "../lib/types";
import { ArrowIcon, CloseIcon } from "./Icons";

interface CardPanelProps {
  detail: CardDetail | null;
  loading: boolean;
  onClose: () => void;
}

export function CardPanel({ detail, loading, onClose }: CardPanelProps) {
  return (
    <aside className="panel" role="dialog" aria-label="Card">
      <div className="panel__head">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <h2 className="panel__title">{detail?.card.title ?? "Reading…"}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{ color: "var(--stone)", padding: 4, height: 28 }}
          >
            <CloseIcon size={16} />
          </button>
        </div>
        {detail && (
          <>
            <div className="panel__path">{detail.card.path}</div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <span className="chip">{detail.card.ext || "file"}</span>
              <span className="chip" style={{ background: "transparent", color: "var(--stone)" }}>
                {detail.chunks} passages
              </span>
              <span className="chip" style={{ background: "transparent", color: "var(--stone)" }}>
                read {relativeTime(detail.card.modified)}
              </span>
            </div>
          </>
        )}
      </div>

      <div className="panel__body">
        {loading || !detail ? (
          <div className="progress" style={{ maxWidth: 180 }}>
            <div className="progress__bar" />
          </div>
        ) : (
          detail.body.slice(0, 6000)
        )}
      </div>

      <div className="panel__foot">
        <button className="btn" onClick={() => detail && api.openPath(detail.card.path)}>
          <ArrowIcon size={15} />
          {brand.strings.openFile}
        </button>
        <span style={{ fontSize: 12, color: "var(--stone)" }}>Esc to close</span>
      </div>
    </aside>
  );
}
