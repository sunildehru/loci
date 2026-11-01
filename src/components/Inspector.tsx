import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { imageSrc } from "../lib/bridge";
import { bytes, homeShort, relative } from "../lib/format";
import { inspector } from "../lib/motion";
import { KIND_LABEL, parseMeta, type Card, type CardDetail } from "../lib/types";
import { Icon } from "./Icons";
import { KindIcon } from "./KindIcon";

export function Inspector({
  card,
  detail,
  loading,
  onClose,
  onOpen,
  onReveal,
}: {
  card: Card | null;
  detail: CardDetail | null;
  loading: boolean;
  onClose: () => void;
  onOpen: (c: Card) => void;
  onReveal: (c: Card) => void;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [card?.id]);

  const meta = card ? parseMeta(card) : {};

  const copy = async () => {
    if (!card) return;
    try {
      await navigator.clipboard.writeText(card.path);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard unavailable */
    }
  };

  const body = detail?.body ?? card?.excerpt ?? "";
  const paragraphs = body.split(/\n\n+/).filter(Boolean).slice(0, 12);

  return (
    <AnimatePresence>
      {card && (
        <motion.aside
          className="inspector"
          variants={inspector}
          initial="initial"
          animate="animate"
          exit="exit"
          key="inspector"
          aria-label="File details"
        >
          <div className="inspector-head">
            <span className="inspector-kind">
              <KindIcon kind={card.kind} path={card.path} size={22} />
              {KIND_LABEL[card.kind] ?? "File"}
            </span>
            <button className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
              <Icon name="close" size={16} />
            </button>
          </div>

          <div className="inspector-scroll">
            {card.kind === "image" && (
              <motion.div
                className="inspector-photo"
                initial={{ opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              >
                <img src={imageSrc(card.path)} alt={card.title} draggable={false} />
                {meta.width && (
                  <span className="photo-badge">{meta.width} × {meta.height}</span>
                )}
              </motion.div>
            )}

            <h2 className="inspector-title">{card.title}</h2>

            <button className="path-line" onClick={copy} title="Copy path">
              <span className="path-text">{homeShort(card.path)}</span>
              <span className="path-copy">{copied ? <Icon name="check" size={13} /> : <Icon name="copy" size={13} />}</span>
            </button>

            <div className="chips">
              <span className="chip">{card.ext.toUpperCase()}</span>
              <span className="chip">{bytes(card.size)}</span>
              <span className="chip">{relative(card.modified)}</span>
              {meta.pages ? <span className="chip">{meta.pages} pages</span> : null}
              {meta.ocr ? <span className="chip chip-accent">OCR</span> : null}
              {meta.scanned ? <span className="chip chip-warn">No text layer</span> : null}
              {meta.author ? <span className="chip">{meta.author}</span> : null}
              {meta.entries ? <span className="chip">{meta.entries} entries</span> : null}
            </div>

            <div className="inspector-section">
              <div className="inspector-label">
                <span>{card.kind === "image" ? "Extracted text" : "Text"}</span>
                <span className="inspector-meta">{detail ? `${detail.chunks} passage${detail.chunks === 1 ? "" : "s"}` : "—"}</span>
              </div>
              {loading ? (
                <div className="skeleton-stack">
                  <div className="skeleton" style={{ width: "92%" }} />
                  <div className="skeleton" style={{ width: "86%" }} />
                  <div className="skeleton" style={{ width: "64%" }} />
                  <div className="skeleton" style={{ width: "78%" }} />
                </div>
              ) : (
                <div className="inspector-body">
                  {paragraphs.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="inspector-foot">
            <button className="btn primary" onClick={() => onOpen(card)}>
              <Icon name="external" size={15} /> Open file
            </button>
            <button className="btn ghost" onClick={() => onReveal(card)}>
              <Icon name="folder" size={15} /> Show in folder
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
