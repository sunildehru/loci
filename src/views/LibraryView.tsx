import { motion } from "framer-motion";
import { BRAND, GREETING } from "../brand";
import { CountUp } from "../components/Bits";
import { EmptyState } from "../components/Feedback";
import { Icon } from "../components/Icons";
import { KindIcon } from "../components/KindIcon";
import { bytes, compact, homeShort, relative } from "../lib/format";
import { listStagger, rowIn } from "../lib/motion";
import {
  KIND_LABEL,
  KINDS,
  type Card,
  type LibraryState,
  type Shelf,
} from "../lib/types";

const kindColor: Record<string, string> = {
  doc: "#A9824B",
  code: "#4A6B8A",
  pdf: "#7A2E2E",
  image: "#5B7A5E",
  sheet: "#5E6B4A",
  slide: "#A45A3A",
  media: "#6B5B8A",
  archive: "#8A8578",
  file: "#6B6F76",
};

export function LibraryView({
  state,
  loading,
  activeShelf,
  indexingShelf,
  onOpenCard,
  onAddShelf,
  onIndexShelf,
  onClearShelf,
  onFilter,
}: {
  state: LibraryState | null;
  loading: boolean;
  activeShelf: number | null;
  indexingShelf: number | null;
  onOpenCard: (c: Card) => void;
  onAddShelf: () => void;
  onIndexShelf: (id: number) => void;
  onClearShelf: () => void;
  onFilter: (id: number) => void;
}) {
  const now = new Date();
  const shelf = state?.shelves.find((s) => s.id === activeShelf) ?? null;
  const recent = (state?.recent ?? []).filter((c) => !shelf || c.shelf_id === shelf.id).slice(0, 8);
  const stats = state?.stats;

  const total = stats ? KINDS.reduce((n, k) => n + (stats.by_kind[k] ?? 0), 0) : 0;

  return (
    <div className="view">
      <header className="page-head">
        <div>
          <motion.div className="eyebrow" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          >
            {shelf ? shelf.name : `${GREETING(now.getHours())}, ${BRAND.user}.`}
          </motion.h1>
          <motion.p className="lede" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.08 }}>
            {shelf ? (
              <>
                {shelf.cards} files in <span className="mono">{homeShort(shelf.path)}</span>
                {shelf.indexed_at ? ` · indexed ${relative(shelf.indexed_at)}` : " · not indexed yet"}
              </>
            ) : stats ? (
              <>
                {stats.cards.toLocaleString()} files across {stats.shelves} shelves · indexed{" "}
                {relative(stats.last_indexed)}
              </>
            ) : (
              "Reading your library…"
            )}
          </motion.p>
        </div>
        <div className="page-actions">
          {shelf && (
            <button className="btn ghost" onClick={onClearShelf}>
              <Icon name="close" size={14} /> All shelves
            </button>
          )}
          <button className="btn primary" onClick={onAddShelf}>
            <Icon name="plus" size={15} /> Add a shelf
          </button>
        </div>
      </header>

      <motion.section
        className="stats"
        initial="initial"
        animate="animate"
        variants={listStagger}
      >
        {[
          { label: "Files", value: shelf ? shelf.cards : stats?.cards ?? 0, note: "on the shelves" },
          { label: "Passages", value: stats?.chunks ?? 0, note: "searchable chunks" },
          { label: "Shelves", value: stats?.shelves ?? 0, note: "folders watched" },
          { label: "On disk", value: null, text: bytes(stats?.bytes ?? 0), note: "never uploaded" },
        ].map((s, i) => (
          <motion.div className="stat" key={s.label} variants={rowIn}>
            <span className="stat-label">{s.label}</span>
            <span className="stat-value">
              {s.value === null ? s.text : <CountUp value={s.value} duration={700 + i * 120} />}
            </span>
            <span className="stat-note">{s.note}</span>
          </motion.div>
        ))}
      </motion.section>

      <motion.section
        className="panel distribution"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="panel-head">
          <h2>The shape of your library</h2>
          <span className="panel-note">{compact(total)} indexed files</span>
        </div>
        <div className="dist-bar" role="img" aria-label="Files by type">
          {total > 0 &&
            KINDS.filter((k) => (stats?.by_kind[k] ?? 0) > 0).map((k) => (
              <motion.span
                key={k}
                className="dist-seg"
                style={{ background: kindColor[k] }}
                initial={{ width: 0 }}
                animate={{ width: `${((stats!.by_kind[k] ?? 0) / total) * 100}%` }}
                transition={{ duration: 0.8, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
                title={`${KIND_LABEL[k]}: ${stats!.by_kind[k]}`}
              />
            ))}
        </div>
        <div className="dist-legend">
          {KINDS.filter((k) => (stats?.by_kind[k] ?? 0) > 0).map((k) => (
            <span className="legend-item" key={k}>
              <span className="legend-dot" style={{ background: kindColor[k] }} />
              {KIND_LABEL[k]}
              <span className="legend-count">{stats!.by_kind[k]}</span>
            </span>
          ))}
        </div>
      </motion.section>

      <section className="block">
        <div className="block-head">
          <h2>Shelves</h2>
          <span className="block-note">{shelf ? "Filtered" : "Click a shelf to filter"}</span>
        </div>
        <div className="shelf-grid">
          {(state?.shelves ?? []).map((s, i) => (
            <ShelfCard
              key={s.id}
              shelf={s}
              index={i}
              active={s.id === activeShelf}
              indexing={s.id === indexingShelf}
              onFilter={() => onFilter(s.id)}
              onIndex={() => onIndexShelf(s.id)}
            />
          ))}
          <motion.button
            className="shelf-card add"
            onClick={onAddShelf}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + (state?.shelves.length ?? 0) * 0.05 }}
          >
            <span className="add-icon"><Icon name="plus" size={18} /></span>
            <span className="add-title">Add a shelf</span>
            <span className="add-note">Point at any folder</span>
          </motion.button>
        </div>
      </section>

      <section className="block">
        <div className="block-head">
          <h2>Recently added</h2>
          <span className="block-note">{recent.length} of {shelf ? shelf.cards : stats?.cards ?? 0}</span>
        </div>
        {loading ? (
          <div className="recent-list">
            {Array.from({ length: 5 }).map((_, i) => (
              <div className="recent-row" key={i}>
                <div className="skeleton" style={{ width: 34, height: 34, borderRadius: 9 }} />
                <div className="skeleton-stack" style={{ flex: 1 }}>
                  <div className="skeleton" style={{ width: "38%" }} />
                  <div className="skeleton" style={{ width: "58%", height: 8 }} />
                </div>
              </div>
            ))}
          </div>
        ) : recent.length === 0 ? (
          <EmptyState
            title="Nothing on this shelf yet"
            body="Add a folder and Mnemoteca will read every file inside — documents, photos, slides, code."
            action={<button className="btn primary" onClick={onAddShelf}><Icon name="plus" size={15} /> Add a shelf</button>}
          />
        ) : (
          <motion.div className="recent-list" initial="initial" animate="animate" variants={listStagger}>
            {recent.map((c) => (
              <motion.button
                key={c.id}
                className="recent-row"
                variants={rowIn}
                onClick={() => onOpenCard(c)}
                whileHover={{ x: 2 }}
                transition={{ duration: 0.18 }}
              >
                <KindIcon kind={c.kind} path={c.path} size={34} thumb />
                <span className="recent-text">
                  <span className="recent-title">{c.title}</span>
                  <span className="recent-sub">{homeShort(c.path)}</span>
                </span>
                <span className="recent-kind">{KIND_LABEL[c.kind]}</span>
                <span className="recent-size">{bytes(c.size)}</span>
                <span className="recent-time">{relative(c.modified)}</span>
              </motion.button>
            ))}
          </motion.div>
        )}
      </section>
    </div>
  );
}

function ShelfCard({
  shelf,
  index,
  active,
  indexing,
  onFilter,
  onIndex,
}: {
  shelf: Shelf;
  index: number;
  active: boolean;
  indexing: boolean;
  onFilter: () => void;
  onIndex: () => void;
}) {
  return (
    <motion.div
      className={`shelf-card ${active ? "active" : ""}`}
      onClick={onFilter}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onFilter()}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.05 + index * 0.06, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -3 }}
    >
      <div className="shelf-top">
        <span className="shelf-icon"><Icon name="folder" size={18} /></span>
        <span className="shelf-card-name">{shelf.name}</span>
        {indexing ? <span className="dot pulse bronze" /> : null}
      </div>
      <div className="shelf-path mono">{homeShort(shelf.path)}</div>
      <span className="shelf-meter">
        <motion.span
          initial={{ width: 0 }}
          animate={{ width: `${Math.min(100, Math.max(6, (shelf.cards / 220) * 100))}%` }}
          transition={{ duration: 0.7, delay: 0.15 + index * 0.05, ease: [0.22, 1, 0.36, 1] }}
        />
      </span>
      <div className="shelf-bottom">
        <span className="shelf-files">{shelf.cards} files</span>
        <span className="shelf-when">{shelf.indexed_at ? relative(shelf.indexed_at) : "not indexed"}</span>
      </div>
      <button
        className={`shelf-index ${indexing ? "busy" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          onIndex();
        }}
        disabled={indexing}
        title={indexing ? "Reading this shelf…" : "Index this shelf"}
        aria-label="Index this shelf"
      >
        <Icon name="refresh" size={13} />
      </button>
    </motion.div>
  );
}
