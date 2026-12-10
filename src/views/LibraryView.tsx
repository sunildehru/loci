import { MotionConfig, motion } from "framer-motion";
import "../styles/room.css";
import { OnThisDay } from "../components/OnThisDay";
import { BRAND, GREETING } from "../brand";
import { CountUp } from "../components/Bits";
import { EmptyState } from "../components/Feedback";
import { Icon } from "../components/Icons";
import { KindIcon } from "../components/KindIcon";
import { imageSrc, isDesktop } from "../lib/bridge";
import { bytes, homeShort, relative } from "../lib/format";
import { cameraDate, dailyMemory, initials, modifiedNewest, shelfShare } from "../lib/story";
import { listStagger, rowIn } from "../lib/motion";
import {
  ENGINE_LABEL,
  KIND_NAME,
  parseMeta,
  type Card,
  type LibraryState,
  type Shelf,
} from "../lib/types";
import { locale, t, tn } from "../lib/i18n";
import { clothFor } from "../lib/binding";
import type { CSSProperties } from "react";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

const dayLabel = (ts: number): string => {
  const d = new Date(ts * 1000);
  const today = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(today) - startOf(d)) / 86400000);
  if (diff <= 0) return t("lib.today");
  if (diff === 1) return t("lib.yesterday");
  if (diff < 7) return d.toLocaleDateString(locale(), { weekday: "long" });
  return d.toLocaleDateString(locale(), { month: "long", day: "numeric" });
};


const clock = (ts: number): string =>
  new Date(ts * 1000).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });

export function LibraryView({
  state,
  loading,
  activeShelf,
  shelfRecent,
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
  shelfRecent?: Card[] | null;
  indexingShelf: number | null;
  onOpenCard: (c: Card) => void;
  onAddShelf: () => void;
  onIndexShelf: (id: number) => void;
  onClearShelf: () => void;
  onFilter: (id: number) => void;
}) {
  const now = new Date();
  const shelf = state?.shelves.find((s) => s.id === activeShelf) ?? null;
  const stats = state?.stats;
  const allRecent = state?.recent ?? [];
  const source = activeShelf !== null && shelfRecent != null ? shelfRecent : allRecent;
  const recent = modifiedNewest(source.filter((c) => activeShelf === null || c.shelf_id === activeShelf));
  const lead = dailyMemory(recent, now);
  const timeline = recent.filter((c) => c.id !== lead?.id).slice(0, 8);
  const totalFiles = (state?.shelves ?? []).reduce((sum, s) => sum + s.cards, 0);

  const groups: { label: string; items: Card[] }[] = [];
  for (const c of timeline) {
    const label = dayLabel(c.modified);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(c);
    else groups.push({ label, items: [c] });
  }

  const latest = relative(stats?.last_indexed);

  return (
    <MotionConfig reducedMotion="user">
    <div className="view story">
      <header className="masthead">
        <div className="masthead-top">
          <motion.span
            className="eyebrow masthead-date"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            {now.toLocaleDateString(locale(), {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </motion.span>
          <div className="page-actions">
            {shelf && (
              <button className="btn ghost" onClick={onClearShelf}>
                <Icon name="close" size={14} /> {t("search.allShelves")}
              </button>
            )}
            <button className="btn primary" onClick={onAddShelf}>
              <Icon name="plus" size={15} /> {t("shelves.add")}
            </button>
          </div>
        </div>

        <motion.h1
          className="masthead-title"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
          {shelf ? (
            <>
              {shelf.name}
              <span className="masthead-period">.</span>
            </>
          ) : (
            <>
              {GREETING(now.getHours())}{isDesktop ? "." : <>, <em>{BRAND.demoUser}.</em></>}
            </>
          )}
        </motion.h1>

        <motion.p
          className="masthead-lede"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.08, duration: 0.4 }}
        >
          {shelf ? (
            <>
              {t("lib.shelfFiles", { n: shelf.cards.toLocaleString() })} <span className="mono">{homeShort(shelf.path)}</span>.
              {" "}{shelf.indexed_at ? t("lib.lastRead", { when: relative(shelf.indexed_at) }) : t("lib.firstPass")}
            </>
          ) : stats ? (
            <>
              {t(stats.shelves === 1 ? "lib.keepOne" : "lib.keepMany", { files: stats.cards.toLocaleString(), shelves: stats.shelves })}{" "}
              {lead ? t("lib.mostRecent", { when: relative(recent[0].modified) }) : t("lib.nothingYet")}
            </>
          ) : (
            t("lib.opening")
          )}
        </motion.p>

        <motion.div
          className="masthead-rule"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          style={{ originX: 0 }}
        />
        <motion.div
          className="masthead-meta"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
        >
          <span>{stats ? t("lib.meta.passages", { n: stats.chunks.toLocaleString() }) : "—"}</span>
          <span className="rule-dot" />
          <span>{t("lib.meta.disk", { size: bytes(stats?.bytes ?? 0) })}</span>
          <span className="rule-dot" />
          <span>{t("lib.meta.indexed", { when: latest })}</span>
        </motion.div>
      </header>

      {loading ? (
        <LeadSkeleton />
      ) : lead ? (
        <LeadStory card={lead} onOpen={() => onOpenCard(lead)} />
      ) : (
        <EmptyState
          art="shelf"
          title={t("lib.emptyTitle")}
          body={t("lib.emptyBody", { app: BRAND.name })}
          action={
            <button className="btn primary" onClick={onAddShelf}>
              <Icon name="plus" size={15} /> {t("shelves.add")}
            </button>
          }
        />
      )}

      {!shelf && <OnThisDay revision={state} onOpenCard={onOpenCard} />}

      {(state?.shelves.length ?? 0) > 0 && (
        <section className="chapters-section">
          <div className="story-label">
            <span>{t("lib.chapters")}</span>
            <span className="story-label-note">
              {shelf ? t("lib.otherShelves") : t("lib.yourFolders")}
            </span>
            <button className="story-label-action" onClick={onAddShelf}>
              <Icon name="plus" size={12} /> {t("lib.newChapter")}
            </button>
          </div>
          <div className="chapters">
            {(state?.shelves ?? []).map((s, i) => (
              <ChapterCard
                key={s.id}
                shelf={s}
                index={i}
                totalFiles={totalFiles}
                active={s.id === activeShelf}
                indexing={s.id === indexingShelf}
                thumbs={allRecent.filter((c) => c.shelf_id === s.id).slice(0, 3)}
                onFilter={() => onFilter(s.id)}
                onIndex={() => onIndexShelf(s.id)}
              />
            ))}
          </div>
        </section>
      )}

      {timeline.length > 0 && (
        <section className="timeline-section">
          <div className="story-label">
            <span>{t("lib.recent")}</span>
            <span className="story-label-note">{t("lib.recentNote", { n: timeline.length })}</span>
          </div>
          <div className="timeline">
            {groups.map((g, gi) => (
              <div className="timeline-group" key={`${g.label}-${gi}`}>
                <motion.div
                  className="timeline-day"
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.05 * gi }}
                >
                  <span>{g.label}</span>
                  <span className="timeline-count">{g.items.length}</span>
                </motion.div>
                <motion.div className="timeline-items" initial="initial" animate="animate" variants={listStagger}>
                  {g.items.map((c) => (
                    <motion.button
                      key={c.id}
                      className="timeline-row"
                      variants={rowIn}
                      onClick={() => onOpenCard(c)}
                      whileHover={{ x: 3 }}
                      transition={{ duration: 0.18 }}
                    >
                      <span className="timeline-time mono">{clock(c.modified)}</span>
                      <span className="timeline-thumb">
                        <KindIcon kind={c.kind} path={c.path} size={38} thumb />
                      </span>
                      <span className="timeline-text">
                        <span className="timeline-title">{c.title}</span>
                        <span className="timeline-sub">
                          {KIND_NAME[c.kind]} <span className="dot-sep">·</span> {homeShort(c.path)}
                        </span>
                      </span>
                      <span className="timeline-size mono">{bytes(c.size)}</span>
                      <Icon name="chevron-right" size={13} />
                    </motion.button>
                  ))}
                </motion.div>
              </div>
            ))}
          </div>
        </section>
      )}

      {stats && (
        <footer className="ledger">
          {[
            { label: t("lib.ledger.files"), value: <CountUp value={stats.cards} /> },
            { label: t("lib.ledger.passages"), value: <CountUp value={stats.chunks} /> },
            { label: t("lib.ledger.disk"), value: bytes(stats.bytes) },
            {
              label: t("lib.ledger.ocr"),
              value: stats.ocr_engine ? ENGINE_LABEL[stats.ocr_engine] ?? stats.ocr_engine : t("lib.ledger.notInstalled"),
            },
            { label: t("lib.ledger.visual"), value: <CountUp value={stats.visual} /> },
          ].map((item, i) => (
            <motion.div
              className="ledger-item"
              key={item.label}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 + i * 0.05 }}
            >
              <span className={`ledger-value ${i === 3 ? "ledger-text" : ""}`}>{item.value}</span>
              <span className="ledger-label">{item.label}</span>
            </motion.div>
          ))}
        </footer>
      )}
    </div>
    </MotionConfig>
  );
}

function LeadStory({ card, onOpen }: { card: Card; onOpen: () => void }) {
  const meta = parseMeta(card);
  const isPhoto = card.kind === "image";
  const hasExcerpt = Boolean(card.excerpt.trim());
  const details = [
    meta.camera,
    meta.lens,
    meta.focal,
    meta.aperture,
    meta.exposure,
    meta.iso ? `ISO ${meta.iso}` : null,
  ].filter(Boolean) as string[];

  return (
    <motion.section
      className="lead"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay: 0.05 }}
    >
      <button className="lead-frame" onClick={onOpen} aria-label={`Open ${card.title}`}>
        {isPhoto ? (
          <img src={imageSrc(card.path)} alt={card.title} draggable={false} />
        ) : (
          <span className="lead-typographic">
            <span className="lead-kicker">{KIND_NAME[card.kind]}</span>
            <span className="lead-document-mark"><KindIcon kind={card.kind} path={card.path} size={42} /></span>
            <span className="lead-lines">{card.title}</span>
            <span className="lead-document-note">A page from your library</span>
          </span>
        )}
        {isPhoto && meta.taken_at && <span className="lead-photo-note"><span>{t("lib.cameraRoll")}</span><strong>{cameraDate(meta.taken_at)}</strong></span>}
        <span className="lead-caption">
          <KindIcon kind={card.kind} path={card.path} size={16} />
          <span>{card.ext.toUpperCase()}</span>
          <span className="rule-dot" />
          <span>{t("lib.modified", { when: relative(card.modified) })}</span>
        </span>
      </button>

      <div className="lead-copy">
        <span className="story-label lead-label">
          <span>{t("lib.memory")}</span>
        </span>
        <h2 className="lead-title">{card.title}</h2>
        <p className="lead-excerpt">{hasExcerpt ? card.excerpt : isPhoto ? t("lib.photoExcerpt") : t("lib.fileExcerpt")}</p>
        {(details.length > 0 || meta.gps) && (
          <div className="lead-details">
            {details.map((d) => (
              <span className="lead-detail" key={d}>
                {d}
              </span>
            ))}
            {meta.gps && (
              <span className="lead-detail">
                <Icon name="pin" size={11} /> {meta.gps.lat.toFixed(2)}, {meta.gps.lon.toFixed(2)}
              </span>
            )}
          </div>
        )}
        <div className="lead-foot">
          <button className="btn primary" onClick={onOpen}>
            {isPhoto ? t("lib.explorePhoto") : t("lib.readIt")} <Icon name="arrow-right" size={14} />
          </button>
          <span className="lead-path mono">{homeShort(card.path)}</span>
        </div>
      </div>
    </motion.section>
  );
}

function ChapterCard({
  shelf,
  index,
  totalFiles,
  active,
  indexing,
  thumbs,
  onFilter,
  onIndex,
}: {
  shelf: Shelf;
  index: number;
  totalFiles: number;
  active: boolean;
  indexing: boolean;
  thumbs: Card[];
  onFilter: () => void;
  onIndex: () => void;
}) {
  const main = thumbs[0] ?? null;
  return (
    <motion.div
      className={`chapter ${active ? "active" : ""}`}
      style={{ "--cloth": clothFor(shelf.id) } as CSSProperties}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.08 + index * 0.05, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -3 }}
    >
      <button className="chapter-open" onClick={onFilter} aria-pressed={active} aria-label={t("lib.openNamed", { name: shelf.name })} />
      <div className="chapter-mosaic" aria-hidden="true">
        <span className="mosaic-back b1" />
        <span className="mosaic-back b2" />
        {main ? (
          main.kind === "image" ? (
            <img className="mosaic-main" src={imageSrc(main.path)} alt="" draggable={false} />
          ) : (
            <span className="mosaic-main mosaic-paper">
              <KindIcon kind={main.kind} path={main.path} size={20} />
              <em>{initials(main.title)}</em>
            </span>
          )
        ) : (
          <span className="mosaic-main mosaic-paper">
            <Icon name="folder" size={20} />
          </span>
        )}
      </div>
      <div className="chapter-top">
        <span className="chapter-num">{ROMAN[index] ?? index + 1}</span>
        {indexing ? <span className="dot pulse bronze" /> : null}
        <button
          className="chapter-index"
          onClick={(e) => {
            e.stopPropagation();
            onIndex();
          }}
          disabled={indexing}
          title={indexing ? t("lib.readingShelf") : t("lib.indexShelf")}
          aria-label={t("lib.indexNamed", { name: shelf.name })}
        >
          <Icon name="refresh" size={13} />
        </button>
      </div>
      <span className="chapter-name">{shelf.name}</span>
      <span className="chapter-path mono">{homeShort(shelf.path)}</span>
      <span className="chapter-meter" role="meter" aria-label={t("lib.shareLabel", { name: shelf.name })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={shelfShare(shelf.cards, totalFiles)} aria-valuetext={t("lib.shareValue", { n: shelf.cards, total: totalFiles })}>
        <motion.span
          initial={{ width: 0 }}
          animate={{ width: `${shelfShare(shelf.cards, totalFiles)}%` }}
          transition={{ duration: 0.8, delay: 0.2 + index * 0.05, ease: [0.22, 1, 0.36, 1] }}
        />
      </span>
      <span className="chapter-bottom">
        <span>{tn("count.files", shelf.cards)}</span>
        <span>{shelf.indexed_at ? relative(shelf.indexed_at) : t("lib.notIndexed")}</span>
      </span>
    </motion.div>
  );
}

function LeadSkeleton() {
  return (
    <div className="lead lead-skeleton">
      <div className="lead-frame skeleton" />
      <div className="lead-copy">
        <div className="skeleton" style={{ width: 120, height: 10 }} />
        <div className="skeleton" style={{ width: "86%", height: 34, marginTop: 18 }} />
        <div className="skeleton" style={{ width: "64%", height: 34, marginTop: 8 }} />
        <div className="skeleton-stack" style={{ marginTop: 18 }}>
          <div className="skeleton" style={{ width: "92%" }} />
          <div className="skeleton" style={{ width: "84%" }} />
        </div>
      </div>
    </div>
  );
}
