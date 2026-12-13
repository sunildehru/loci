// The Library's front page: a frontispiece and ledger, the bookcase, the
// year in pages and what the library holds. See docs/DESIGN.md.
import { motion } from "framer-motion";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import plate from "../assets/plates/marot-library.jpg";
import { clothFor } from "../lib/binding";
import { activityDays, modelStatus, timeline } from "../lib/bridge";
import { composition, lastSevenDays, lastTwelveMonths, nextStep, spinesFor, type NextStep } from "../lib/dashboard";
import { bytes } from "../lib/format";
import type { DayBucket } from "../lib/generated/DayBucket";
import { CountUp } from "./Bits";
import { Icon } from "./Icons";
import { locale, t, tn } from "../lib/i18n";
import type { MonthBucket } from "../lib/generated/MonthBucket";
import { KIND_LABEL, type Kind, type ModelStatus, type Shelf, type Stats } from "../lib/types";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/**
 * An engraved plate, printed in the theme's ink, with its caption. The image is
 * a greyscale ink mask (see docs/DESIGN.md); defaults to the library interior.
 */
export function Plate({ src = plate, ratio = 1400 / 931, alt = t("front.plateAlt"), caption = t("front.plateCaption"), className = "" }: {
  src?: string;
  ratio?: number;
  alt?: string;
  caption?: string;
  className?: string;
}) {
  return (
    <figure className={`plate ${className}`}>
      <div className="plate-paper">
      <motion.div
        className="plate-ink"
        style={{ "--plate": `url(${src})`, aspectRatio: ratio } as CSSProperties}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        role="img"
        aria-label={alt}
      />
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

type Go = (view: "settings" | "timeline") => void;

function ModuleHead({ title, hint, onOpen, openLabel }: { title: string; hint: string; onOpen: () => void; openLabel: string }) {
  return (
    <header className="module-head">
      <h3>{title}</h3>
      <span className="module-hint" title={hint} aria-label={hint}><Icon name="info" size={13} /></span>
      <button className="icon-btn module-open" onClick={onOpen} aria-label={openLabel} title={openLabel}>
        <Icon name="chevron-right" size={15} />
      </button>
    </header>
  );
}

/** The last seven days: one column a day, its dot grown by the files changed that day. */
function WeekModule({ shelfId, onGo, onCount }: { shelfId: number | null; onGo: Go; onCount: (n: number) => void }) {
  const [buckets, setBuckets] = useState<DayBucket[] | null>(null);
  useEffect(() => {
    let live = true;
    activityDays(7, shelfId).then(b => { if (live) setBuckets(b); }).catch(() => { if (live) setBuckets([]); });
    return () => { live = false; };
  }, [shelfId]);
  const week = lastSevenDays(buckets ?? [], new Date());
  const total = week.reduce((n, d) => n + d.cards, 0);
  const max = Math.max(1, ...week.map(d => d.cards));
  const busiest = week.reduce((a, b) => (b.cards > a.cards ? b : a), week[0]);
  useEffect(() => { if (buckets) onCount(total); }, [buckets, total, onCount]);
  const weekday = (d: Date, style: "narrow" | "long") => d.toLocaleDateString(locale(), { weekday: style });
  return (
    <section className="module">
      <ModuleHead title={t("front.week")} hint={t("front.weekHint")} onOpen={() => onGo("timeline")} openLabel={t("front.openTimeline")} />
      <div className="week-figure">
        <strong>{buckets === null ? "…" : total.toLocaleString(locale())}</strong>
        <span>
          <b>{t("front.weekFiles")}</b>
          {total > 0 && busiest.cards > 0 ? t("front.busiest", { day: weekday(busiest.date, "long") }) : t("front.quiet")}
        </span>
      </div>
      <ol className="week-days">
        {week.map((d, i) => {
          const size = d.cards ? 10 + Math.round(Math.sqrt(d.cards / max) * 16) : 8;
          return (
            <li key={d.day} className={i === 6 ? "today" : ""} title={`${d.date.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "short" })}: ${tn("count.files", d.cards)}`}>
              <span className="week-dot-box">
                <motion.span className={`week-dot${d.cards ? " on" : ""}`} initial={{ scale: 0 }} animate={{ scale: 1 }}
                  transition={{ delay: 0.15 + i * 0.05, type: "spring", stiffness: 320, damping: 20 }} style={{ width: size, height: size }} />
              </span>
              <span className="week-letter">{weekday(d.date, "narrow")}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** How the library can be searched: words always, meaning and look when their models are in. */
function FindableModule({ status, images, onGo }: { status: ModelStatus | null; images: number; onGo: Go }) {
  const rows = status
    ? [
        { label: t("front.byWords"), done: status.chunks, of: status.chunks, off: false },
        { label: t("front.byMeaning"), done: status.text_vectors, of: status.chunks, off: !status.text },
        { label: t("front.byLook"), done: status.embedded_images, of: images, off: !status.visual },
      ]
    : [];
  return (
    <section className="module">
      <ModuleHead title={t("front.findable")} hint={t("front.findableHint")} onOpen={() => onGo("settings")} openLabel={t("front.openRecognition")} />
      <ul className="findable">
        {rows.map((r, i) => {
          const pct = r.off || !r.of ? 0 : Math.round((Math.min(r.done, r.of) / r.of) * 100);
          return (
            <li key={r.label} className={r.off ? "off" : ""}>
              <span className="findable-label">{r.label}</span>
              <span className="findable-meter">
                <motion.span initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ delay: 0.2 + i * 0.08, duration: 0.7, ease: [0.22, 1, 0.36, 1] }} />
              </span>
              <span className="findable-value mono">{r.off ? t("front.notInstalled") : `${pct}%`}</span>
            </li>
          );
        })}
        {!status && <li className="findable-wait">…</li>}
      </ul>
    </section>
  );
}

/** One work item worth doing now, when there is one. */
function NextStepBanner({ step, onGo }: { step: NextStep; onGo: Go }) {
  if (!step) return null;
  const title = step.kind === "embed-photos" ? t("next.photos", { n: step.n })
    : step.kind === "embed-passages" ? t("next.passages", { n: step.n.toLocaleString(locale()) })
    : t("next.meaning");
  const body = step.kind === "embed-photos" ? t("next.photosBody") : step.kind === "embed-passages" ? t("next.passagesBody") : t("next.meaningBody");
  return (
    <motion.aside className="next-step" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
      <div>
        <p className="next-title">{title}</p>
        <p className="next-body">{body}</p>
      </div>
      <button className="btn primary" onClick={() => onGo("settings")}>{t("next.open")} <Icon name="arrow-right" size={14} /></button>
    </motion.aside>
  );
}

/**
 * The front page's overview: the week and how findable the library is, its
 * figures with a line each, and the one next step if there is one.
 */
export function Overview({ stats, shelfCount, latest, onGo }: { stats: Stats; shelfCount: number; latest: string; onGo: Go }) {
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const [week, setWeek] = useState<number | null>(null);
  useEffect(() => { modelStatus().then(setStatus).catch(() => {}); }, [stats.cards, stats.chunks]);
  const images = stats.by_kind.image ?? 0;
  const top = composition(stats.by_kind).slice(0, 3)
    .map(p => `${p.files.toLocaleString(locale())} ${(KIND_LABEL[p.kind as Kind] ?? p.kind).toLocaleLowerCase(locale())}`).join(" · ");
  const figures = [
    { label: t("lib.ledger.files"), value: <CountUp value={stats.cards} />, note: top },
    { label: t("lib.ledger.passages"), value: <CountUp value={stats.chunks} />, note: t("front.perFile", { n: stats.cards ? (stats.chunks / stats.cards).toFixed(1) : "0" }) },
    { label: t("lib.ledger.disk"), value: bytes(stats.bytes), note: t(shelfCount === 1 ? "front.acrossOne" : "front.acrossMany", { n: shelfCount }) },
    { label: t("front.indexed"), value: latest, note: week === null ? "…" : t("front.weekNote", { n: week }) },
  ];
  return (
    <>
      <div className="modules">
        <WeekModule shelfId={null} onGo={onGo} onCount={setWeek} />
        <FindableModule status={status} images={images} onGo={onGo} />
      </div>
      <dl className="figures">
        {figures.map((f, i) => (
          <motion.div key={f.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.05 }}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
            <dd className="figure-note">{f.note}</dd>
          </motion.div>
        ))}
      </dl>
      <NextStepBanner step={nextStep(status, images)} onGo={onGo} />
    </>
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
