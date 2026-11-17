import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../components/Icons";
import { KindIcon } from "../components/KindIcon";
import { imageSrc, monthCards, places as fetchPlaces, timeline, type MonthBucket, type Place } from "../lib/bridge";
import { relative } from "../lib/format";
import { listStagger, rowIn } from "../lib/motion";
import { aspect, barScale, cluster, fillMonths, fitBounds, gridStep, monthLabel, project } from "../lib/timelineLayout";
import type { Card } from "../lib/types";
import type { Notify } from "../state/useToasts";
import "../styles/timeline-view.css";

type Tab = "months" | "places";

export function TimelineView({ shelfId, shelfName, revision, notify, onOpenCard }: {
  shelfId: number | null;
  shelfName: string | null;
  revision: unknown;
  notify: Notify;
  onOpenCard: (id: number, fallback?: Partial<Card>) => void;
}) {
  const [tab, setTab] = useState<Tab>("months");
  const [buckets, setBuckets] = useState<MonthBucket[] | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [geo, setGeo] = useState<Place[] | null>(null);

  useEffect(() => {
    let live = true;
    timeline(shelfId).then(b => {
      if (!live) return;
      setBuckets(b);
      setMonth(m => (m && b.some(x => x.month === m) ? m : b[0]?.month ?? null));
    }).catch(e => notify("Could not read the timeline", String(e), "warn"));
    fetchPlaces(shelfId).then(p => { if (live) setGeo(p); }).catch(() => setGeo([]));
    return () => { live = false; };
  }, [shelfId, revision, notify]);

  useEffect(() => {
    if (!month) { setCards(null); return; }
    let live = true;
    setCards(null);
    monthCards(month, shelfId).then(c => { if (live) setCards(c); }).catch(() => setCards([]));
    return () => { live = false; };
  }, [month, shelfId, revision]);

  const months = useMemo(() => fillMonths(buckets ?? []), [buckets]);
  const peak = Math.max(1, ...months.map(b => b.cards));
  const years = useMemo(() => {
    const out: { year: string; from: number; count: number }[] = [];
    months.forEach((b, i) => {
      const y = b.month.slice(0, 4);
      if (!out.length || out[out.length - 1].year !== y) out.push({ year: y, from: i, count: 0 });
      out[out.length - 1].count++;
    });
    return out;
  }, [months]);

  const selected = months.find(b => b.month === month);
  const photos = (cards ?? []).filter(c => c.kind === "image");
  const others = (cards ?? []).filter(c => c.kind !== "image");

  return (
    <div className="view timeline-view">
      <header className="page-head">
        <div>
          <p className="eyebrow">Your library through time{shelfName ? ` · ${shelfName}` : ""}</p>
          <h1>Timeline</h1>
          <p className="lede">Files by the month they were made: photographs by when they were taken, everything else by when it last changed.</p>
        </div>
        <div className="segmented" role="tablist" aria-label="Timeline view">
          {(["months", "places"] as Tab[]).map(t => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {tab === t && <motion.span layoutId="seg-pill" className="seg-pill" transition={{ type: "spring", stiffness: 480, damping: 38 }} />}
              <Icon name={t === "months" ? "calendar" : "pin"} size={14} /><span>{t === "months" ? "Months" : "Places"}</span>
            </button>
          ))}
        </div>
      </header>

      {tab === "months" ? (
        <>
          {buckets === null ? (
            <div className="river skeleton" style={{ height: 180 }} />
          ) : months.length === 0 ? (
            <p className="lede">Nothing dated yet. Add a shelf and its files will line up here.</p>
          ) : (
            <div className="river-wrap">
              <div className="river" role="listbox" aria-label="Months" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(14px, 46px))` }}>
                {months.map((b, i) => (
                  <button
                    key={b.month}
                    role="option"
                    aria-selected={b.month === month}
                    aria-label={`${monthLabel(b.month, "long")}: ${b.cards} files, ${b.photos} photos`}
                    className={`river-bar ${b.month === month ? "on" : ""} ${b.cards === 0 ? "empty" : ""}`}
                    disabled={b.cards === 0}
                    onClick={() => setMonth(b.month)}
                  >
                    <motion.span
                      className="river-fill"
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: barScale(b.cards, peak) }}
                      transition={{ delay: Math.min(0.6, i * 0.012), type: "spring", stiffness: 220, damping: 26 }}
                    >
                      <span className="river-photos" style={{ height: `${b.cards ? (b.photos / b.cards) * 100 : 0}%` }} />
                    </motion.span>
                    <span className="river-tip">{monthLabel(b.month)} · {b.cards}</span>
                  </button>
                ))}
              </div>
              <div className="river-years" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(14px, 46px))` }}>
                {years.map(y => <span key={y.year} style={{ gridColumn: `${y.from + 1} / span ${y.count}` }}>{y.year}</span>)}
              </div>
              <div className="river-legend"><span className="swatch files" /> files <span className="swatch photos" /> photographs</div>
            </div>
          )}

          <AnimatePresence mode="popLayout">
            {selected && (
              <motion.section key={selected.month} className="month" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <div className="month-head">
                  <h2>{monthLabel(selected.month, "long")}</h2>
                  <span>{selected.cards} file{selected.cards === 1 ? "" : "s"}{selected.photos ? ` · ${selected.photos} photograph${selected.photos === 1 ? "" : "s"}` : ""}</span>
                </div>
                {cards === null ? (
                  <div className="month-grid">{[0, 1, 2, 3].map(i => <div key={i} className="skeleton month-skel" />)}</div>
                ) : (
                  <>
                    {photos.length > 0 && (
                      <motion.div className="contact-sheet" variants={listStagger} initial="initial" animate="animate">
                        {photos.map(c => (
                          <motion.button key={c.id} className="contact" variants={rowIn} onClick={() => onOpenCard(c.id, c)} title={c.title}>
                            <img src={imageSrc(c.path)} alt={c.title} loading="lazy" draggable={false} />
                            <span className="contact-cap">{c.title}</span>
                          </motion.button>
                        ))}
                      </motion.div>
                    )}
                    {others.length > 0 && (
                      <motion.ul className="month-list" variants={listStagger} initial="initial" animate="animate">
                        {others.map(c => (
                          <motion.li key={c.id} variants={rowIn}>
                            <button onClick={() => onOpenCard(c.id, c)}>
                              <KindIcon kind={c.kind} path={c.path} size={32} />
                              <span className="month-title">{c.title}</span>
                              <span className="month-when">{relative(c.modified)}</span>
                            </button>
                          </motion.li>
                        ))}
                      </motion.ul>
                    )}
                  </>
                )}
              </motion.section>
            )}
          </AnimatePresence>
        </>
      ) : (
        <PlacesMap places={geo} onOpenCard={onOpenCard} />
      )}
    </div>
  );
}

function PlacesMap({ places, onOpenCard }: { places: Place[] | null; onOpenCard: (id: number, fallback?: Partial<Card>) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  if (places === null) return <div className="skeleton" style={{ height: 420, borderRadius: 18 }} />;
  if (places.length === 0) {
    return (
      <div className="places-empty glass">
        <Icon name="pin" size={22} />
        <p>No photograph in this view kept a location.</p>
        <span>Locations come from camera GPS, when a shelf's privacy rules keep it.</span>
      </div>
    );
  }
  const bounds = fitBounds(places, 0.15, 0.4);
  const ratio = Math.min(2.8, Math.max(1.9, aspect(bounds)));
  const W = 1000, H = Math.round(W / ratio);
  const spanLon = bounds.east - bounds.west, spanLat = bounds.north - bounds.south;
  const groups = cluster(places, Math.max(spanLon, spanLat) / 40);
  const step = gridStep(Math.max(spanLon, spanLat));
  const lons: number[] = [], lats: number[] = [];
  for (let x = Math.ceil(bounds.west / step) * step; x <= bounds.east; x += step) lons.push(+x.toFixed(4));
  for (let y = Math.ceil(bounds.south / step) * step; y <= bounds.north; y += step) lats.push(+y.toFixed(4));
  const fmt = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(step < 1 ? 1 : 0)}°${v >= 0 ? pos : neg}`;

  return (
    <div className="places">
      <svg className="places-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${places.length} geotagged photographs`}>
        <defs>
          <radialGradient id="glow"><stop offset="0%" stopColor="var(--bronze)" stopOpacity="0.55" /><stop offset="100%" stopColor="var(--bronze)" stopOpacity="0" /></radialGradient>
        </defs>
        {lons.map(l => { const { x } = project(0, l, bounds, W, H); return <g key={`x${l}`}><line x1={x} x2={x} y1={0} y2={H} className="grat" /><text x={x + 4} y={H - 8} className="grat-label">{fmt(l, "E", "W")}</text></g>; })}
        {lats.map(l => { const { y } = project(l, 0, bounds, W, H); return <g key={`y${l}`}><line x1={0} x2={W} y1={y} y2={y} className="grat" /><text x={6} y={y - 5} className="grat-label">{fmt(l, "N", "S")}</text></g>; })}
        {groups.map((g, i) => {
          const { x, y } = project(g.lat, g.lon, bounds, W, H);
          const r = 5 + Math.sqrt(g.places.length) * 3;
          const on = hover === i;
          return (
            <g key={i} className={`pin ${on ? "on" : ""}`} transform={`translate(${x} ${y})`}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
              onClick={() => onOpenCard(g.places[0].card_id, { title: g.places[0].title, path: g.places[0].path, kind: "image" })}
              tabIndex={0} role="button" aria-label={`${g.places.length} photograph${g.places.length === 1 ? "" : "s"} near ${g.lat.toFixed(2)}, ${g.lon.toFixed(2)}`}
              onKeyDown={e => { if (e.key === "Enter") onOpenCard(g.places[0].card_id); }}>
              <circle r={r * 3} fill="url(#glow)" />
              <circle r={r} className="pin-dot" />
              {g.places.length > 1 && <text className="pin-count" dy="0.35em">{g.places.length}</text>}
            </g>
          );
        })}
      </svg>
      <AnimatePresence>
        {hover !== null && groups[hover] && (() => {
          const g = groups[hover];
          const { x, y } = project(g.lat, g.lon, bounds, W, H);
          return (
            <motion.div className="pin-card glass" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}>
              <img src={imageSrc(g.places[0].path)} alt="" />
              <span>{g.places[0].title}{g.places.length > 1 ? ` +${g.places.length - 1}` : ""}</span>
            </motion.div>
          );
        })()}
      </AnimatePresence>
      <p className="places-note">Drawn offline from your photos' coordinates: no map tiles, nothing requested from the network.</p>
    </div>
  );
}
