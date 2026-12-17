// The preview beside search results: the selected file, its matching words
// marked, and what you can do with it, each with its keys.
import { Eye, ExternalLink, FolderOpen, Link2, PanelRightOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { getCard, imageSrc, openCard, revealCard } from "../lib/bridge";
import { PdfFirstPage } from "./PdfFirstPage";
import { bytes, homeShort, relative } from "../lib/format";
import { highlight } from "../lib/highlight";
import { t } from "../lib/i18n";
import { KIND_NAME, type CardDetail, type Hit } from "../lib/types";
import type { Notify } from "../state/useToasts";

export function SearchPreview({ hit, terms, onInspect, onPeek, notify }: {
  hit: Hit;
  terms: readonly string[];
  onInspect: () => void;
  onPeek?: () => void;
  notify: Notify;
}) {
  const [detail, setDetail] = useState<CardDetail | null>(null);
  useEffect(() => {
    let live = true;
    setDetail(null);
    // A short pause, so arrowing quickly through results does not load each one.
    const timer = window.setTimeout(() => {
      getCard(hit.card_id).then(d => { if (live) setDetail(d); }).catch(() => {});
    }, 90);
    return () => { live = false; window.clearTimeout(timer); };
  }, [hit.card_id]);

  const mod = navigator.platform.toLowerCase().includes("mac") ? "⌘" : "Ctrl+";
  const paragraphs = (detail?.body ?? hit.snippet.replace(/[«»]/g, ""))
    .split(/\n\n+/).filter(Boolean);
  // The paragraphs that contain a match come first; the opening is the fallback.
  const withMatch = paragraphs.filter(p => highlight(p, terms).some(x => x.hit));
  const shown = (withMatch.length ? withMatch : paragraphs).slice(0, 4);
  const card = detail?.card;
  const copy = () => navigator.clipboard.writeText(hit.path).then(() => notify(t("toast.pathCopied"), hit.path, "ok")).catch(() => {});

  return (
    <aside className="preview" aria-label={t("preview.label")}>
      {hit.kind === "image" ? (
        <div className="preview-photo"><img src={imageSrc(hit.path)} alt={hit.title} draggable={false} /></div>
      ) : hit.kind === "pdf" ? (
        <PdfFirstPage key={hit.path} path={hit.path} className="preview-pdf" />
      ) : null}
      <div className="preview-body">
        <p className="preview-kind">{KIND_NAME[hit.kind]} · {hit.shelf_name}</p>
        <h2>{hit.title}</h2>
        <p className="preview-path">{homeShort(hit.path)}</p>
        {card && <p className="preview-meta">{bytes(card.size)} · {t("lib.modified", { when: relative(card.modified) })}</p>}
        {hit.kind !== "image" || withMatch.length ? (
          <div className="preview-text">
            {shown.map((p, i) => (
              <p key={i}>{highlight(p.length > 420 ? `${p.slice(0, 419)}…` : p, terms).map((part, j) => part.hit ? <mark key={j}>{part.text}</mark> : part.text)}</p>
            ))}
          </div>
        ) : null}
      </div>
      <div className="preview-actions">
        <button onClick={onInspect}><PanelRightOpen size={15} /> {t("preview.inspect")}<kbd>↵</kbd></button>
        {onPeek && <button onClick={onPeek}><Eye size={15} /> {t("ql.action")}<kbd>{mod}Y</kbd></button>}
        <button onClick={() => void openCard(hit.card_id)}><ExternalLink size={15} /> {t("insp.open")}<kbd>{mod}↵</kbd></button>
        <button onClick={() => void revealCard(hit.card_id)}><FolderOpen size={15} /> {t("tidy.show")}<kbd>{mod}⇧↵</kbd></button>
        <button onClick={copy}><Link2 size={15} /> {t("insp.copyPath")}<kbd>{mod}⇧C</kbd></button>
      </div>
    </aside>
  );
}
