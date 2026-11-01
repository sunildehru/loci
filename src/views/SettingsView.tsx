import { motion } from "framer-motion";
import { BRAND } from "../brand";
import { Kbd } from "../components/Bits";
import { Icon } from "../components/Icons";
import { bytes, homeShort, relative } from "../lib/format";
import { rowIn } from "../lib/motion";
import type { Shelf, Stats } from "../lib/types";

export function SettingsView({
  stats,
  shelves,
  onAddShelf,
  onRemoveShelf,
  onIndexShelf,
  indexingShelf,
}: {
  stats: Stats | null;
  shelves: Shelf[];
  onAddShelf: () => void;
  onRemoveShelf: (id: number) => void;
  onIndexShelf: (id: number) => void;
  indexingShelf: number | null;
}) {
  return (
    <div className="view settings">
      <header className="page-head">
        <div>
          <div className="eyebrow">Preferences</div>
          <h1>Settings</h1>
          <p className="lede">Private by architecture. No account, no sync, no telemetry.</p>
        </div>
        <button className="btn primary" onClick={onAddShelf}>
          <Icon name="plus" size={15} /> Add a shelf
        </button>
      </header>

      <motion.section className="panel" initial="initial" animate="animate" variants={{ animate: { transition: { staggerChildren: 0.05 } } }}>
        <motion.div variants={rowIn} className="panel-head">
          <h2>Shelves</h2>
          <span className="panel-note">{shelves.length} folders watched</span>
        </motion.div>
        <div className="settings-shelves">
          {shelves.map((s) => (
            <motion.div className="settings-shelf" key={s.id} variants={rowIn}>
              <span className="settings-shelf-icon"><Icon name="folder" size={17} /></span>
              <div className="settings-shelf-text">
                <span className="settings-shelf-name">{s.name}</span>
                <span className="settings-shelf-path mono">{homeShort(s.path)}</span>
              </div>
              <span className="settings-shelf-count">{s.cards} files</span>
              <span className="settings-shelf-when">{s.indexed_at ? relative(s.indexed_at) : "never"}</span>
              <button className="btn ghost sm" onClick={() => onIndexShelf(s.id)} disabled={indexingShelf !== null}>
                <Icon name="refresh" size={13} /> {indexingShelf === s.id ? "Reading…" : "Index"}
              </button>
              <button className="icon-btn danger" onClick={() => onRemoveShelf(s.id)} title="Remove shelf">
                <Icon name="trash" size={14} />
              </button>
            </motion.div>
          ))}
          {shelves.length === 0 && (
            <p className="settings-empty">No shelves yet. Add a folder to start building your library.</p>
          )}
        </div>
      </motion.section>

      <div className="settings-grid">
        <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
          <div className="panel-head">
            <h2>Privacy</h2>
            <span className="badge"><Icon name="shield" size={12} /> Local only</span>
          </div>
          <dl className="kv">
            <dt>Index location</dt>
            <dd>App data folder → library.db (SQLite, WAL mode)</dd>
            <dt>Original files</dt>
            <dd>Read-only. Never written to or moved.</dd>
            <dt>Network</dt>
            <dd>None. No model downloads, no crash reporting, no update pings.</dd>
            <dt>Search</dt>
            <dd>SQLite FTS5 (BM25) + deterministic sketch re-ranking.</dd>
          </dl>
        </motion.section>

        <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
          <div className="panel-head">
            <h2>Reading</h2>
            <span className={`badge ${stats?.ocr ? "" : "muted"}`}>
              <Icon name={stats?.ocr ? "eye" : "info"} size={12} />
              OCR {stats?.ocr ? "ready" : "unavailable"}
            </span>
          </div>
          <dl className="kv">
            <dt>Documents</dt>
            <dd>Markdown, text, Word (.docx), RTF, HTML, EPUB</dd>
            <dt>PDF</dt>
            <dd>Text layer extracted; scans flagged for OCR</dd>
            <dt>Office</dt>
            <dd>PowerPoint, Excel, OpenDocument</dd>
            <dt>Images</dt>
            <dd>OCR through the system <span className="mono">tesseract</span> binary when installed</dd>
            <dt>Anything else</dt>
            <dd>Printable text is recovered from unknown binaries; media and archives are listed by name</dd>
            <dt>Indexed now</dt>
            <dd>{stats ? `${stats.cards.toLocaleString()} files · ${bytes(stats.bytes)}` : "—"}</dd>
          </dl>
        </motion.section>
      </div>

      <div className="settings-grid">
        <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
          <div className="panel-head"><h2>Keyboard</h2></div>
          <ul className="shortcuts">
            <li><span>Focus search</span><span><Kbd>⌘F</Kbd></span></li>
            <li><span>Command palette</span><span><Kbd>⌘K</Kbd></span></li>
            <li><span>Move through results</span><span><Kbd>↑</Kbd> <Kbd>↓</Kbd></span></li>
            <li><span>Open the selected file</span><span><Kbd>↵</Kbd></span></li>
            <li><span>Close panel or clear search</span><span><Kbd>esc</Kbd></span></li>
          </ul>
        </motion.section>

        <motion.section className="panel about" variants={rowIn} initial="initial" animate="animate">
          <div className="about-mark"><Icon name="library" size={26} /></div>
          <h2>{BRAND.name}</h2>
          <p>{BRAND.positioning}</p>
          <div className="about-meta">
            <span>Version {BRAND.version}</span>
            <span>{BRAND.origin}</span>
            <span>Engine: mnemoteca-core — Rust, SQLite FTS5</span>
          </div>
        </motion.section>
      </div>
    </div>
  );
}
