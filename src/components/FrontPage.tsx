// The Library's front page: a frontispiece and ledger, the bookcase, the
// year in pages and what the library holds. See docs/DESIGN.md.
import { motion } from "framer-motion";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import plate from "../assets/plates/marot-library.jpg";
import { clothFor } from "../lib/binding";
import { timeline } from "../lib/bridge";
import { composition, lastTwelveMonths, spinesFor } from "../lib/dashboard";
import { locale, t, tn } from "../lib/i18n";
import type { MonthBucket } from "../lib/generated/MonthBucket";
import { KIND_LABEL, type Kind, type Shelf } from "../lib/types";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** The engraved plate, printed in the theme's ink, with its caption. */
export function Frontispiece({ ledger }: { ledger: { label: string; value: ReactNode }[] }) {
  return (
    <section className="front-top">
      <figure className="plate">
        <motion.div
          className="plate-ink"
          style={{ "--plate": `url(${plate})` } as CSSProperties}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
          role="img"
          aria-label={t("front.plateAlt")}
        />
        <figcaption>{t("front.plateCaption")}</figcaption>
      </figure>
      <dl className="front-ledger" aria-label={t("front.ledger")}>
        <p className="eyebrow">{t("front.ledger")}</p>
        {ledger.map((row, i) => (
          <motion.div key={row.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.06 }}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </motion.div>
        ))}
      </dl>
    </section>
  );
}

function spineColour(cloth: string, tone: number): string {
  return tone >= 0 ? `color-mix(in srgb, ${cloth} ${100 - tone}%, #fff)` : `color-mix(in srgb, ${cloth} ${100 + tone}%, #000)`;
}

/** The shelves as a bookcase: one volume per file in each shelf's cloth, the last one leaning. */
export function Bookcase({ shelves, active, onShelf }: { shelves: Shelf[]; active: number | null; onShelf: (id: number) => void }) {
  return (
    <section className="front-section bookcase-section">
      <header className="front-head">
        <h2>{t("front.bookcase")}</h2>
        <span>{t("front.bookcaseNote", { n: 28 })}</span>
      </header>
      <div className="bookcase">
        {shelves.map((s, si) => {
          const spines = spinesFor(s.id, s.cards);
          const cloth = clothFor(s.id);
          return (
            <button key={s.id} className={`bay${active === s.id ? " on" : ""}`} onClick={() => onShelf(s.id)}
              aria-label={t("lib.openNamed", { name: s.name })} title={s.path}>
              <span className="bay-books">
                {spines.map((sp, i) => (
                  <motion.span
                    key={i}
                    className={`book${sp.bands ? " banded" : ""}${i === spines.length - 1 && spines.length > 2 ? " leaning" : ""}`}
                    style={{ height: `${sp.height}%`, width: sp.width, background: spineColour(cloth, sp.tone) } as CSSProperties}
                    initial={{ scaleY: 0, opacity: 0 }}
                    animate={{ scaleY: 1, opacity: 1 }}
                    transition={{ delay: 0.1 + si * 0.08 + i * 0.012, duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                  />
                ))}
              </span>
              <span className="bay-board" />
              <span className="bay-label">
                <em>{ROMAN[si] ?? si + 1}</em>
                <strong>{s.name}</strong>
                <span>{tn("count.files", s.cards)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Files made or changed in each of the last twelve months, photographs inked in bronze. */
export function YearInPages({ shelfId }: { shelfId: number | null }) {
  const [buckets, setBuckets] = useState<MonthBucket[] | null>(null);
  useEffect(() => {
    let live = true;
    timeline(shelfId).then(b => { if (live) setBuckets(b); }).catch(() => { if (live) setBuckets([]); });
    return () => { live = false; };
  }, [shelfId]);
  const now = new Date();
  const months = useMemo(() => lastTwelveMonths(buckets ?? [], now), [buckets]); // eslint-disable-line react-hooks/exhaustive-deps
  const max = Math.max(1, ...months.map(m => m.cards));
  const total = months.reduce((n, m) => n + m.cards, 0);
  // Drawn near its displayed size, so labels stay at text size rather than scaling up.
  const W = 640, H = 110, gap = 12, bw = (W - gap * 11) / 12;
  const letter = (m: string) => {
    const [y, mo] = m.split("-").map(Number);
    return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString(locale(), { month: "narrow", timeZone: "UTC" });
  };
  return (
    <section className="front-section year">
      <header className="front-head">
        <h2>{t("front.year")}</h2>
        <span>{buckets === null ? "…" : t("front.yearNote", { n: total.toLocaleString(locale()) })}</span>
      </header>
      <svg className="year-chart" viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label={t("front.yearNote", { n: total })}>
        <line x1="0" x2={W} y1={H + 0.5} y2={H + 0.5} className="year-base" />
        {months.map((m, i) => {
          const x = i * (bw + gap);
          const h = (m.cards / max) * (H - 8);
          const ph = (m.photos / max) * (H - 8);
          const current = i === 11;
          return (
            <g key={m.month}>
              <title>{`${m.month}: ${tn("count.files", m.cards)}, ${tn("count.photos", m.photos)}`}</title>
              <motion.rect x={x} width={bw} rx="1.5" className={current ? "year-bar current" : "year-bar"}
                initial={{ y: H, height: 0 }} animate={{ y: H - h, height: h }} transition={{ delay: 0.2 + i * 0.035, duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />
              {ph > 0 && (
                <motion.rect x={x} width={bw} rx="1.5" className="year-photos"
                  initial={{ y: H, height: 0 }} animate={{ y: H - ph, height: ph }} transition={{ delay: 0.3 + i * 0.035, duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />
              )}
              <text x={x + bw / 2} y={H + 16} className={current ? "year-label current" : "year-label"}>{letter(m.month)}</text>
            </g>
          );
        })}
      </svg>
      <p className="year-legend"><i className="k files" /> {t("timeline.files")} <i className="k photos" /> {t("timeline.photos")}</p>
    </section>
  );
}

/** What the library holds: one ruled bar divided by kind, then the figures. */
export function Composition({ byKind }: { byKind: Record<string, number> }) {
  const parts = composition(byKind);
  return (
    <section className="front-section holds">
      <header className="front-head">
        <h2>{t("front.holds")}</h2>
      </header>
      <div className="holds-bar" role="img" aria-label={parts.map(p => `${KIND_LABEL[p.kind as Kind] ?? p.kind} ${Math.round(p.share * 100)}%`).join(", ")}>
        {parts.map((p, i) => (
          <motion.span key={p.kind} className={`kd-${p.kind}`} initial={{ flexGrow: 0 }} animate={{ flexGrow: p.share }}
            transition={{ delay: 0.25 + i * 0.05, duration: 0.7, ease: [0.22, 1, 0.36, 1] }} />
        ))}
      </div>
      <ol className="holds-list">
        {parts.map(p => (
          <li key={p.kind}>
            <i className={`kd-${p.kind}`} />
            <span>{KIND_LABEL[p.kind as Kind] ?? p.kind}</span>
            <span className="mono">{p.files.toLocaleString(locale())}</span>
            <span className="mono share">{Math.round(p.share * 100)}%</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
