// The library wall: everything you keep, each shown as what it is.
import { motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { clothFor } from "../lib/binding";
import { imageSrc, pdfSrc, recentCards } from "../lib/bridge";
import { pdfThumb } from "../lib/pdfThumb";
import { relative } from "../lib/format";
import { t, type MessageKey } from "../lib/i18n";
import { KIND_NAME, type Card, type Shelf } from "../lib/types";
import { displayTitle, faceFor, kindLabel } from "../lib/wall";
import "../styles/wall.css";

export type WallTab = "everything" | "recent" | "photos" | "documents" | "rediscover";
export const WALL_TABS: [WallTab, MessageKey][] = [
  ["everything", "wall.everything"],
  ["recent", "wall.recent"],
  ["photos", "wall.photos"],
  ["documents", "wall.documents"],
  ["rediscover", "wall.rediscover"],
];

const WEEK = 7 * 86400;
const DOC_KINDS = new Set(["doc", "pdf", "slide", "sheet"]);

/** Which cards a tab shows, in what order. Rediscover: older things, shuffled by the day so it changes daily. */
export function cardsForTab(cards: Card[], tab: WallTab, now = Date.now() / 1000): Card[] {
  switch (tab) {
    case "recent": return cards.filter(c => c.modified >= now - WEEK);
    case "photos": return cards.filter(c => c.kind === "image");
    case "documents": return cards.filter(c => DOC_KINDS.has(c.kind));
    case "rediscover": {
      const day = Math.floor(now / 86400);
      const old = cards.filter(c => c.modified < now - 30 * 86400);
      return [...old].sort((a, b) => ((a.id * 2654435761 + day) % 997) - ((b.id * 2654435761 + day) % 997));
    }
    default: return cards;
  }
}

/** A PDF's first page, drawn once it scrolls near the view; the printed page until then or if it cannot be drawn. */
function PdfPage({ card, lead }: { card: Card; lead: string }) {
  const [thumb, setThumb] = useState<string | null | undefined>(undefined);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let live = true;
    const io = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      io.disconnect();
      pdfThumb(pdfSrc(card.path)).then(t => { if (live) setThumb(t); });
    }, { rootMargin: "400px" });
    io.observe(el);
    return () => { live = false; io.disconnect(); };
  }, [card.path]);
  return (
    <span className="wall-pdf" ref={box}>
      {thumb ? <img src={thumb} alt="" draggable={false} /> : <PrintedPage title={displayTitle(card)} lead={lead} pdf />}
      <span className="wall-badge">PDF</span>
    </span>
  );
}

/** A miniature printed page: what a document looks like before you open it. */
function PrintedPage({ title, lead, pdf }: { title: string; lead: string; pdf?: boolean }) {
  return (
    <span className={`wall-sheet${pdf ? " is-pdf" : ""}`}>
      <span className="wall-paper">
        <span className="wall-paper-title">{title}</span>
        {lead ? <span className="wall-paper-text">{lead}</span> : <span className="wall-paper-lines" aria-hidden="true"><i /><i /><i /><i /></span>}
      </span>
    </span>
  );
}

// Where the pointer is, and which control (if any) took focus from a mouse
// click rather than the keyboard, tracked for the whole page from load: a
// wall that mounts after the click (coming from another view) still knows,
// and re-renders cannot lose it. (`:focus-visible` cannot tell: a key press
// makes a clicked button count as keyboard-focused before keydown handlers.)
const input: { pointer: { x: number; y: number } | null; clicked: Element | null } = { pointer: null, clicked: null };
if (typeof window !== "undefined") {
  let lastInput: "pointer" | "keyboard" = "keyboard";
  const at = (e: PointerEvent) => { input.pointer = { x: e.clientX, y: e.clientY }; };
  window.addEventListener("pointermove", at, { passive: true });
  window.addEventListener("pointerdown", e => { lastInput = "pointer"; at(e); }, true);
  window.addEventListener("keydown", () => { lastInput = "keyboard"; }, true);
  window.addEventListener("focusin", e => { input.clicked = lastInput === "pointer" ? (e.target as Element) : null; });
}

function WallCard({ card, shelf, index, onOpen, onPeek }: { card: Card; shelf?: Shelf; index: number; onOpen: () => void; onPeek?: () => void }) {
  const face = faceFor(card);
  const title = displayTitle(card);
  const source = `${shelf?.name ?? ""}${shelf ? " · " : ""}${relative(card.modified)}`;
  return (
    <motion.button
      className={`wall-card face-${face.kind} kind-${card.kind}`}
      style={{ "--cloth": shelf ? clothFor(shelf.id) : "var(--line)" } as CSSProperties}
      onClick={onOpen}
      onKeyDown={e => { if (e.key === " " && onPeek) { e.preventDefault(); onPeek(); } }}
      data-card={card.id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 18) * 0.025, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      aria-label={`${title}, ${KIND_NAME[card.kind]}`}
    >
      {face.kind === "photo" && <img src={imageSrc(card.path)} alt="" loading="lazy" draggable={false} />}
      {face.kind === "pdf" && <PdfPage card={card} lead={face.lead} />}
      {face.kind === "quote" && <blockquote>{face.text}</blockquote>}
      {face.kind === "code" && <pre>{face.lines.join("\n")}</pre>}
      {face.kind === "table" && (
        <span className="wall-table">
          <table>
            <tbody>{face.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
          </table>
          {face.columns > 3 && <span className="wall-more">{t("wall.moreColumns", { n: face.columns - 3 })}</span>}
        </span>
      )}
      {face.kind === "page" && <PrintedPage title={title} lead={face.lead} />}
      <span className="wall-cap">
        <b>{title}</b>
        <span>{kindLabel(KIND_NAME[card.kind], card.ext)} · {source}</span>
      </span>
    </motion.button>
  );
}

export function LibraryWall({ shelves, activeShelf, revision, tab, onOpen, onPeek }: {
  shelves: Shelf[];
  activeShelf: number | null;
  /** Anything that changes when the library does; the wall reloads on it. */
  revision: unknown;
  tab: WallTab;
  onOpen: (c: Card) => void;
  /** Space on a card: a quick look without leaving the wall. */
  onPeek?: (c: Card) => void;
}) {
  const [cards, setCards] = useState<Card[] | null>(null);
  // As in Finder, Space previews the card under the pointer as well as the
  // focused one. Space still types in a field, and still presses a control
  // reached from the keyboard; a button that merely kept focus after a mouse
  // click (the rail's Library, a tab) does not count, and is not pressed
  // again. The card is looked up where the pointer is at the moment Space is
  // pressed, not from hover events, which stop while a preview covers the
  // wall and do not fire when the wall scrolls under a still pointer.
  const byId = useRef(new Map<number, Card>());
  byId.current = new Map((cards ?? []).map(c => [c.id, c]));
  // The latest handler, so the listener below is registered once and never
  // re-created when the parent re-renders.
  const peek = useRef(onPeek);
  peek.current = onPeek;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = input.pointer;
      if (!peek.current || e.key !== " " || e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !at) return;
      const el = document.activeElement as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      const keyboardOnControl = !!el && /^(BUTTON|A)$/.test(el.tagName) &&
        !el.classList.contains("wall-card") && el !== input.clicked;
      if (typing || keyboardOnControl || document.querySelector('[role="dialog"]:not(.ql)')) return;
      // The topmost thing under the pointer, looking through a preview that
      // is still fading out, must be a card.
      const top = document.elementsFromPoint(at.x, at.y).find(n => !n.closest(".ql-scrim"));
      const under = top?.closest<HTMLElement>(".wall-card[data-card]");
      const card = under && byId.current.get(Number(under.dataset.card));
      if (!card) return;
      e.preventDefault();
      peek.current(card);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    let live = true;
    recentCards(60, activeShelf).then(c => { if (live) setCards(c); }).catch(() => { if (live) setCards([]); });
    return () => { live = false; };
  }, [activeShelf, revision]);
  const byShelf = useMemo(() => new Map(shelves.map(s => [s.id, s])), [shelves]);
  const shown = useMemo(() => cardsForTab(cards ?? [], tab), [cards, tab]);

  if (cards === null) {
    return <div className="wall">{Array.from({ length: 10 }, (_, i) => <span key={i} className="wall-card skeleton" style={{ height: 120 + (i % 3) * 60 }} />)}</div>;
  }
  if (shown.length === 0) {
    return <p className="wall-empty">{t(tab === "rediscover" ? "wall.nothingOld" : "wall.nothingHere")}</p>;
  }
  return (
    <div className="wall" key={tab}>
      {shown.map((c, i) => <WallCard key={c.id} card={c} shelf={byShelf.get(c.shelf_id)} index={i} onOpen={() => onOpen(c)} onPeek={onPeek && (() => onPeek(c))} />)}
    </div>
  );
}
