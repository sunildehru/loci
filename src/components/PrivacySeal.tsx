import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useId, useRef, useState } from "react";
import { t } from "../lib/i18n";

/** A scalloped wax-seal outline: twelve lobes around a centre. Pure, built once. */
function sealPath(cx = 12, cy = 12, outer = 10.4, inner = 8.9, lobes = 12): string {
  const step = (Math.PI * 2) / lobes;
  let d = "";
  for (let i = 0; i < lobes; i++) {
    const a = i * step - Math.PI / 2;
    const mid = a + step / 2;
    const p = (r: number, ang: number) => `${(cx + r * Math.cos(ang)).toFixed(2)} ${(cy + r * Math.sin(ang)).toFixed(2)}`;
    d += i === 0 ? `M${p(inner, a)}` : "";
    d += `Q${p(outer + 1.2, mid)} ${p(inner, a + step)}`;
  }
  return d + "Z";
}
const SEAL = sealPath();

export function SealMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="seal-mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={SEAL} className="seal-wax" />
      <circle cx="12" cy="12" r="5.6" className="seal-ring" />
      {/* A closed book pressed into the wax. */}
      <path d="M9.6 9.2h4.8v5.6H9.6zM12 9.2v5.6" className="seal-book" />
    </svg>
  );
}

const POINTS = [
  ["seal.index", "seal.indexBody"],
  ["seal.files", "seal.filesBody"],
  ["seal.network", "seal.networkBody"],
  ["seal.logs", "seal.logsBody"],
] as const;

/** "Nothing leaves this machine", stated where the storage is shown, with the details one click away. */
export function PrivacySeal({ onSettings }: { onSettings: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("mousedown", away);
    return () => window.removeEventListener("mousedown", away);
  }, [open]);

  return (
    <div className="seal" ref={box}>
      <button className="seal-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}>
        <SealMark size={20} />
        <span>{t("seal.title")}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={id}
            ref={panel}
            className="seal-panel"
            role="dialog"
            aria-label={t("seal.title")}
            tabIndex={-1}
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } }}
          >
            <div className="seal-panel-head">
              <SealMark size={34} />
              <p>{t("seal.lede")}</p>
            </div>
            <dl>
              {POINTS.map(([title, body]) => (
                <div key={title}>
                  <dt>{t(title)}</dt>
                  <dd>{t(body)}</dd>
                </div>
              ))}
            </dl>
            <button className="btn sm ghost" onClick={() => { setOpen(false); onSettings(); }}>{t("seal.settings")}</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
