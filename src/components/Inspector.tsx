import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { imageSrc } from "../lib/bridge";
import { bytes, homeShort, relative } from "../lib/format";
import { cameraDate } from "../lib/story";
import { inspector } from "../lib/motion";
import { ENGINE_LABEL, KIND_LABEL, parseMeta, type Card, type CardDetail } from "../lib/types";
import type { Notify } from "../state/useToasts";
import { Curation } from "./Curation";
import { Icon } from "./Icons";
import { KindIcon } from "./KindIcon";

export function Inspector({
  card,
  detail,
  loading,
  onClose,
  onOpen,
  onReveal,
  onOpenCard,
  onForget,
  notify,
}: {
  card: Card | null;
  detail: CardDetail | null;
  loading: boolean;
  onClose: () => void;
  onOpen: (c: Card) => void;
  onReveal: (c: Card) => void;
  onOpenCard: (id: number, fallback?: Partial<Card>) => void;
  onForget: (c: Card, exclude: boolean) => void;
  notify: Notify;
}) {
  const [copied, setCopied] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const [exclude, setExclude] = useState(true);
  useEffect(() => { setCopied(false); setConfirmForget(false); }, [card?.id]);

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

  const currentDetail = detail?.card.id === card?.id ? detail : null;
  const body = currentDetail?.body ?? card?.excerpt ?? "";
  const paragraphs = body.split(/\n\n+/).filter(Boolean).slice(0, 12);

  return (
    <MotionConfig reducedMotion="user"><AnimatePresence>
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
                {meta.width && meta.height && (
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
              {meta.ocr ? (
                <span className="chip chip-accent">
                  OCR{meta.ocr_engine ? ` · ${ENGINE_LABEL[meta.ocr_engine] ?? meta.ocr_engine}` : ""}
                </span>
              ) : null}
              {meta.visual ? <span className="chip chip-visual">Visual index</span> : null}
              {meta.scanned && card.kind !== "image" ? <span className="chip chip-warn">No text layer</span> : null}
              {meta.author ? <span className="chip">{meta.author}</span> : null}
              {meta.entries ? <span className="chip">{meta.entries} entries</span> : null}
            </div>

            {card.kind === "image" && (meta.camera || meta.lens || meta.aperture || meta.exposure || meta.iso || meta.focal || meta.taken_at || meta.gps || meta.width || meta.height) && (
              <div className="exif-card">
                <div className="exif-head">
                  <span className="exif-title">Photograph</span>
                  {meta.taken_at && (
                    <span className="exif-date">
                      {cameraDate(meta.taken_at)}
                    </span>
                  )}
                </div>
                <dl className="exif-grid">
                  {meta.camera && (
                    <>
                      <dt>Camera</dt>
                      <dd>{meta.camera}</dd>
                    </>
                  )}
                  {meta.lens && (
                    <>
                      <dt>Lens</dt>
                      <dd>{meta.lens}</dd>
                    </>
                  )}
                  {(meta.aperture || meta.exposure) && (
                    <>
                      <dt>Exposure</dt>
                      <dd>{[meta.aperture, meta.exposure].filter(Boolean).join(" · ")}</dd>
                    </>
                  )}
                  {(meta.iso || meta.focal) && (
                    <>
                      <dt>Settings</dt>
                      <dd>{[meta.focal, meta.iso ? `ISO ${meta.iso}` : null].filter(Boolean).join(" · ")}</dd>
                    </>
                  )}
                  {meta.gps && (
                    <>
                      <dt>Location</dt>
                      <dd className="exif-gps">
                        <Icon name="pin" size={12} />
                        {meta.gps.lat.toFixed(3)}, {meta.gps.lon.toFixed(3)}
                      </dd>
                    </>
                  )}
                  {(meta.width || meta.height) && (
                    <>
                      <dt>Dimensions</dt>
                      <dd>{meta.width ?? "—"} × {meta.height ?? "—"}</dd>
                    </>
                  )}
                </dl>
              </div>
            )}

            {(card.kind !== "image" || meta.ocr) && <div className="inspector-section">
              <div className="inspector-label">
                <span>{card.kind === "image" ? "Extracted text" : "Text"}</span>
                <span className="inspector-meta">{currentDetail ? `${currentDetail.chunks} passage${currentDetail.chunks === 1 ? "" : "s"}` : "—"}</span>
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
                  {paragraphs.length === 0 && <p className="inspector-empty">No readable text was extracted from this file. Open the original to view its contents.</p>}
                  {paragraphs.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>
              )}
            </div>}
            {card.kind === "image" && !meta.ocr && <p className="inspector-image-note">{meta.visual ? "Indexed by appearance. This photograph has no extracted text." : "No text was extracted from this image."}</p>}

            {currentDetail && <Curation card={card} notify={notify} onOpenCard={onOpenCard} />}

            {currentDetail && (
              <div className="forget-row">
                {confirmForget ? (
                  <>
                    <button className="btn sm danger" onClick={() => onForget(card, exclude)}><Icon name="eye-off" size={13} /> Forget it</button>
                    <label><input type="checkbox" checked={exclude} onChange={e => setExclude(e.target.checked)} /> and skip it in future scans</label>
                    <button className="btn sm ghost" onClick={() => setConfirmForget(false)}>Keep</button>
                  </>
                ) : (
                  <button className="btn sm ghost" onClick={() => setConfirmForget(true)} title="Remove this card from the library; the file is not touched">
                    <Icon name="eye-off" size={13} /> Forget this file…
                  </button>
                )}
              </div>
            )}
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
    </AnimatePresence></MotionConfig>
  );
}
