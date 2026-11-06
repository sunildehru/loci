import { motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { BRAND } from "../brand";
import { Kbd } from "../components/Bits";
import { Icon } from "../components/Icons";
import {
  downloadModels,
  modelStatus,
  onModelsProgress,
  onVisualProgress,
  visualIndex,
  platform,
} from "../lib/bridge";
import { bytes, homeShort, relative } from "../lib/format";
import { rowIn } from "../lib/motion";
import {
  ENGINE_LABEL,
  type DownloadProgress,
  type ModelStatus,
  type Shelf,
  type Stats,
} from "../lib/types";

export function SettingsView({
  stats,
  shelves,
  onAddShelf,
  onRemoveShelf,
  onIndexShelf,
  indexingShelf, active, externalBusy, onBusyChange, onRefresh,
}: {
  stats: Stats | null;
  shelves: Shelf[];
  onAddShelf: () => void;
  onRemoveShelf: (id: number) => void;
  onIndexShelf: (id: number) => void;
  indexingShelf: number | null;
  active: boolean;
  externalBusy: boolean;
  onBusyChange: (busy:boolean) => void;
  onRefresh: () => Promise<void>;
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

      <RecognitionPanel stats={stats} active={active} unavailable={indexingShelf !== null || externalBusy} onBusyChange={onBusyChange} onRefresh={onRefresh} />

      <motion.section className="panel" initial="initial" animate="animate" variants={{ animate: { transition: { staggerChildren: 0.05 } } }}>
        <motion.div variants={rowIn} className="panel-head">
          <h2>Shelves</h2>
          <span className="panel-note">{shelves.length} folders in the library</span>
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
              <button className="btn ghost sm" onClick={() => onIndexShelf(s.id)} disabled={indexingShelf !== null || externalBusy}>
                <Icon name="refresh" size={13} /> {indexingShelf === s.id ? "Reading…" : "Index"}
              </button>
              <button className="icon-btn danger" onClick={() => onRemoveShelf(s.id)} disabled={indexingShelf !== null || externalBusy} title={`Remove ${s.name} from the index`}>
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
            <dd>Only when you ask for a model download. No telemetry, no update pings.</dd>
            <dt>Search</dt>
            <dd>SQLite FTS5 (BM25) + sketch re-ranking + optional CLIP visual similarity.</dd>
          </dl>
        </motion.section>

        <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
          <div className="panel-head">
            <h2>Reading</h2>
            <span className={`badge ${stats?.ocr ? "" : "muted"}`}>
              <Icon name={stats?.ocr ? "eye" : "info"} size={12} />
              {stats?.ocr_engine ? ENGINE_LABEL[stats.ocr_engine] ?? stats.ocr_engine : "No OCR"}
            </span>
          </div>
          <dl className="kv">
            <dt>Documents</dt>
            <dd>Markdown, text, Word (.docx), RTF, HTML, EPUB</dd>
            <dt>PDF</dt>
            <dd>Existing text layers only. Image-only scans are flagged, not transcribed.</dd>
            <dt>Office</dt>
            <dd>PowerPoint, Excel, OpenDocument</dd>
            <dt>Photos</dt>
            <dd>Dimensions, EXIF (camera, lens, exposure, date, GPS) and text through the best available recognizer</dd>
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
            <li><span>Focus search</span><span><Kbd>{platform() === "mac" ? "⌘F" : "Ctrl+F"}</Kbd></span></li>
            <li><span>Command palette</span><span><Kbd>{platform() === "mac" ? "⌘K" : "Ctrl+K"}</Kbd></span></li>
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
            <span>Engine: mnemoteca-core — Rust, SQLite FTS5, ONNX</span>
          </div>
        </motion.section>
      </div>
    </div>
  );
}

/** OCR + visual model status, with on-demand downloads. */
function RecognitionPanel({ stats, active, unavailable, onBusyChange, onRefresh }: { stats: Stats | null; active:boolean; unavailable:boolean; onBusyChange:(v:boolean)=>void; onRefresh:()=>Promise<void> }) {
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const [download, setDownload] = useState<DownloadProgress | null>(null);
  const [busy, setBusy] = useState<"ocr" | "visual" | null>(null);
  const [embed, setEmbed] = useState<{ done: number; total: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try { setStatus(await modelStatus()); } catch (e) { setNote(`Could not check recognition: ${String(e)}`); }
  }, []);

  useEffect(() => {
    if (active) void refresh();
  }, [refresh, active, stats]);

  useEffect(() => {
    if (!busy) return;
    const offModels = onModelsProgress(setDownload);
    const offVisual = onVisualProgress(setEmbed);
    return () => {
      offModels();
      offVisual();
    };
  }, [busy]);

  const getModels = async (kind: "ocr" | "visual") => {
    if (unavailable || busy) return;
    onBusyChange(true); setBusy(kind);
    setNote(null);
    try {
      await downloadModels(kind, setDownload);
      await Promise.all([refresh(), onRefresh()]);
      setNote(kind === "ocr" ? "Recognizer ready. Index a shelf again to process older photos." : "Visual model ready. Embed your photos next.");
    } catch (e) {
      setNote(String(e));
    } finally {
      onBusyChange(false); setBusy(null);
      setDownload(null);
    }
  };

  const embedPhotos = async () => {
    if (unavailable || busy) return;
    onBusyChange(true); setBusy("visual");
    setEmbed({done:0,total:0});
    setNote(null);
    try {
      const n = await visualIndex(setEmbed);
      await Promise.all([refresh(), onRefresh()]);
      setNote(n ? `Added ${n} photo${n === 1 ? "" : "s"} to visual search.` : "No new photos were embedded. Unsupported or unreadable photos may remain.");
    } catch (e) {
      setNote(String(e));
    } finally {
      onBusyChange(false); setBusy(null);
      setEmbed(null);
    }
  };

  const images = stats?.by_kind.image ?? 0;
  const ocrReady = Boolean(status?.ocr_engine);
  const offerPaddle = !!status && !status.paddle && !status.engines.some(e => e === "apple-vision" || e === "windows-media");
  const visualReady = Boolean(status?.visual);
  const embedded = status?.embedded_images ?? 0;
  const pct = download && download.total ? Math.round((download.done / download.total) * 100) : 0;

  return (
    <motion.section
      className="panel recognition"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      <div className="panel-head">
        <h2>Recognition</h2>
        <span className="panel-note">Best engine available, on this machine</span>
      </div>

      <div className="recog-grid">
        <div className="recog-item">
          <div className="recog-head">
            <span className="recog-icon"><Icon name="eye" size={16} /></span>
            <div>
              <span className="recog-title">Text in photos</span>
              <span className="recog-sub">
                {ocrReady
                  ? `Reading with ${ENGINE_LABEL[status?.ocr_engine ?? ""] ?? status?.ocr_engine}`
                  : status ? "No recognizer yet" : "Checking recognizers…"}
              </span>
            </div>
            <span className={`badge ${ocrReady ? "" : "muted"}`}>{ocrReady ? "Ready" : "Optional"}</span>
          </div>
          <p className="recog-body">
            {status?.engines.includes("apple-vision")
              ? "Apple Vision reads photos with the system engine — nothing to download."
              : status?.engines.includes("windows-media")
                ? "Windows OCR reads photos with the system engine. Install more language packs in Windows settings for other scripts."
                : status?.ocr_engine === "tesseract" ? "System Tesseract is available. Install the optional PaddleOCR model to try it before Tesseract."
                : "PaddleOCR reads signs, screenshots and phone photos offline using its English recognition model. About 13 MiB, downloaded once."}
          </p>
          <div className="recog-actions">
            {offerPaddle ? (
              <button className="btn ghost sm" onClick={() => getModels("ocr")} disabled={busy !== null || unavailable || !status}>
                <Icon name="download" size={13} /> {busy === "ocr" ? `Downloading… ${pct}%` : "Download OCR models"}
              </button>
            ) : (
              <span className="recog-foot">{ocrReady ? "Photos are read during indexing." : "Checking local availability."}</span>
            )}
          </div>
          {busy === "ocr" && download && (
            <span className="recog-progress">
              <motion.span animate={{ width: `${pct}%` }} transition={{ duration: 0.2 }} />
            </span>
          )}
        </div>

        <div className="recog-item">
          <div className="recog-head">
            <span className="recog-icon"><Icon name="image" size={16} /></span>
            <div>
              <span className="recog-title">Photos by what they show</span>
              <span className="recog-sub">
                {visualReady
                  ? `${embedded.toLocaleString()} of ${images.toLocaleString()} photos embedded`
                  : "CLIP visual model not downloaded"}
              </span>
            </div>
            <span className={`badge ${visualReady ? "" : "muted"}`}>{visualReady ? "On" : "Optional"}</span>
          </div>
          <p className="recog-body">
            Search for “a paper receipt” even when the filename says IMG_0042. CLIP compares your words with the photo on this device. About 149 MiB, downloaded once.
          </p>
          <div className="recog-actions">
            {!visualReady ? (
              <button className="btn ghost sm" onClick={() => getModels("visual")} disabled={busy !== null || unavailable || !status}>
                <Icon name="download" size={13} /> {busy === "visual" && !embed ? `Downloading… ${pct}%` : "Download visual model"}
              </button>
            ) : (
              <button className="btn ghost sm" onClick={embedPhotos} disabled={busy !== null || unavailable || embedded >= images}>
                <Icon name="sparkle" size={13} /> {busy === "visual" && embed ? `Embedding ${embed.done}/${embed.total}` : "Embed photos"}
              </button>
            )}
            {status && (
              <span className="recog-size">
                {bytes(status.visual_bytes)} {visualReady ? "installed" : "download"}
              </span>
            )}
          </div>
          {busy === "visual" && download && (
            <span className="recog-progress">
              <motion.span animate={{ width: `${pct}%` }} transition={{ duration: 0.2 }} />
            </span>
          )}
          {embed && (
            <span className="recog-progress">
              <motion.span animate={{ width: `${embed.total ? (embed.done / embed.total) * 100 : 0}%` }} />
            </span>
          )}
        </div>
      </div>
      {note && <p className="recog-note" role="status">{note}</p>}
    </motion.section>
  );
}
