// Quick Look: a large preview over the page without leaving it, as in Finder.
// Space (or Ctrl/Cmd+Y) opens it on the focused file or the card under the
// pointer; Space, Esc or a click outside closes it; Enter opens the details.
import { AnimatePresence, motion } from "framer-motion";
import { ExternalLink, PanelRightOpen, X } from "lucide-react";
import { useEffect, useState } from "react";
import { getCard, imageSrc, openCard } from "../lib/bridge";
import { bytes, homeShort, relative } from "../lib/format";
import { t } from "../lib/i18n";
import { KIND_NAME, type Card, type CardDetail } from "../lib/types";
import { cleanText, displayTitle } from "../lib/wall";
import { PdfFirstPage } from "./PdfFirstPage";

/** What to look at: a card id, with the card itself when the caller has it. */
export type Peek = { id: number; card?: Card };

export function QuickLook({ peek, onClose, onInspect }: { peek: Peek | null; onClose: () => void; onInspect: (c: Card) => void }) {
  const [detail, setDetail] = useState<CardDetail | null>(null);
  useEffect(() => {
    setDetail(null);
    if (!peek) return;
    let live = true;
    getCard(peek.id).then(d => { if (live) setDetail(d); }).catch(() => {});
    return () => { live = false; };
  }, [peek?.id]);
  const card = peek ? (peek.card ?? (detail?.card.id === peek.id ? detail.card : null)) : null;

  useEffect(() => {
    if (!peek) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onClose(); }
      else if (e.key === "Enter" && card) { e.preventDefault(); e.stopPropagation(); onClose(); onInspect(card); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); e.stopPropagation(); onClose(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [peek, card, onClose, onInspect]);

  const paragraphs = cleanText(detail?.body ?? card?.excerpt ?? "").split(/\n\n+/).filter(Boolean).slice(0, 14);

  return (
    <AnimatePresence>
      {card && (
        <motion.div className="ql-scrim" onMouseDown={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.14 } }} transition={{ duration: 0.16 }}>
          <motion.div
            className={`ql kind-${card.kind}`}
            role="dialog"
            aria-modal="true"
            aria-label={displayTitle(card)}
            onMouseDown={e => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 4, transition: { duration: 0.14, ease: [0.4, 0, 1, 1] } }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
          >
            <header className="ql-head">
              <div>
                <h2>{displayTitle(card)}</h2>
                <p>{KIND_NAME[card.kind]} · {bytes(card.size)} · {relative(card.modified)} · <span className="mono">{homeShort(card.path)}</span></p>
              </div>
              <button className="ql-btn" onClick={() => { onClose(); onInspect(card); }}><PanelRightOpen size={15} /> {t("preview.inspect")}</button>
              <button className="ql-btn" onClick={() => void openCard(card.id)}><ExternalLink size={15} /> {t("insp.open")}</button>
              <button className="ql-x" onClick={onClose} aria-label={t("welcome.close")}><X size={17} /></button>
            </header>
            <div className="ql-body">
              {card.kind === "image" ? (
                <img className="ql-photo" src={imageSrc(card.path)} alt={card.title} draggable={false} />
              ) : card.kind === "pdf" ? (
                <div className="ql-split">
                  <PdfFirstPage path={card.path} width={620} className="ql-pdf" />
                  <div className="ql-text">{paragraphs.map((p, i) => <p key={i}>{p}</p>)}</div>
                </div>
              ) : card.kind === "code" ? (
                <pre className="ql-code">{detail?.body ?? card.excerpt}</pre>
              ) : (
                <div className="ql-text ql-reading">{paragraphs.length ? paragraphs.map((p, i) => <p key={i}>{p}</p>) : <p className="ql-none">{t("insp.noText")}</p>}</div>
              )}
            </div>
            <footer className="ql-foot">{t("ql.hint")}</footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
