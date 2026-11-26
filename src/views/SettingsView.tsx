import { AnimatePresence, motion } from "framer-motion";
import { Fragment } from "react";
import { ShelfRulesEditor } from "../components/ShelfRulesEditor";
import { LibraryDataPanel, LocalModelPanel } from "../components/SettingsPanels";
import type { Notify } from "../state/useToasts";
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
  textIndex,
  getSettings,
  setSetting,
} from "../lib/bridge";
import { bytes, homeShort, relative } from "../lib/format";
import { rowIn } from "../lib/motion";
import { t } from "../lib/i18n";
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
  indexingShelf, active, externalBusy, onBusyChange, onRefresh, notify,
}: {
  notify: Notify;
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
  const [rulesFor, setRulesFor] = useState<number | null>(null);
  return (
    <div className="view settings">
      <header className="page-head">
        <div>
          <div className="eyebrow">{t("settings.eyebrow")}</div>
          <h1>{t("nav.settings")}</h1>
          <p className="lede">{t("settings.lede")}</p>
        </div>
        <button className="btn primary" onClick={onAddShelf}>
          <Icon name="plus" size={15} /> {t("shelves.add")}
        </button>
      </header>

      <RecognitionPanel stats={stats} active={active} unavailable={indexingShelf !== null || externalBusy} onBusyChange={onBusyChange} onRefresh={onRefresh} />

      <motion.section className="panel" initial="initial" animate="animate" variants={{ animate: { transition: { staggerChildren: 0.05 } } }}>
        <motion.div variants={rowIn} className="panel-head">
          <h2>{t("shelves.title")}</h2>
          <span className="panel-note">{t("settings.folders", { n: shelves.length })}</span>
        </motion.div>
        <div className="settings-shelves">
          {shelves.map((s) => (
            <Fragment key={s.id}>
            <motion.div className="settings-shelf" variants={rowIn}>
              <span className="settings-shelf-icon"><Icon name="folder" size={17} /></span>
              <div className="settings-shelf-text">
                <span className="settings-shelf-name">{s.name}</span>
                <span className="settings-shelf-path mono">{homeShort(s.path)}</span>
              </div>
              <span className="settings-shelf-count">{t("settings.files", { n: s.cards })}</span>
              <span className="settings-shelf-when">{s.indexed_at ? relative(s.indexed_at) : t("settings.never")}</span>
              <button className="btn ghost sm" onClick={() => onIndexShelf(s.id)} disabled={indexingShelf !== null || externalBusy}>
                <Icon name="refresh" size={13} /> {indexingShelf === s.id ? t("settings.reading") : t("settings.index")}
              </button>
              <button className={`btn ghost sm ${rulesFor === s.id ? "on" : ""}`} aria-expanded={rulesFor === s.id}
                onClick={() => setRulesFor(rulesFor === s.id ? null : s.id)} title={t("settings.rulesHint")}>
                <Icon name="settings" size={13} /> {t("settings.rules")}
              </button>
              <button className="icon-btn danger" onClick={() => onRemoveShelf(s.id)} disabled={indexingShelf !== null || externalBusy} title={t("settings.removeShelf", { name: s.name })}>
                <Icon name="trash" size={14} />
              </button>
            </motion.div>
            <AnimatePresence initial={false}>
              {rulesFor === s.id && <ShelfRulesEditor shelfId={s.id} notify={notify} onSaved={() => void onRefresh()} />}
            </AnimatePresence>
            </Fragment>
          ))}
          {shelves.length === 0 && (
            <p className="settings-empty">{t("settings.noShelves")}</p>
          )}
        </div>
      </motion.section>

      <div className="settings-grid">
        <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
          <div className="panel-head">
            <h2>{t("settings.privacy")}</h2>
            <span className="badge"><Icon name="shield" size={12} /> {t("settings.localOnly")}</span>
          </div>
          <dl className="kv">
            <dt>{t("privacy.indexLocation")}</dt>
            <dd>{t("privacy.indexLocationBody")}</dd>
            <dt>{t("privacy.originals")}</dt>
            <dd>{t("privacy.originalsBody")}</dd>
            <dt>{t("privacy.network")}</dt>
            <dd>{t("privacy.networkBody")}</dd>
            <dt>{t("privacy.deleting")}</dt>
            <dd>{t("privacy.deletingBody")}</dd>
            <dt>{t("privacy.photos")}</dt>
            <dd>{t("privacy.photosBody")}</dd>
            <dt>{t("privacy.search")}</dt>
            <dd>{t("privacy.searchBody")}</dd>
          </dl>
        </motion.section>

        <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
          <div className="panel-head">
            <h2>{t("reading.title")}</h2>
            <span className={`badge ${stats?.ocr ? "" : "muted"}`}>
              <Icon name={stats?.ocr ? "eye" : "info"} size={12} />
              {stats?.ocr_engine ? ENGINE_LABEL[stats.ocr_engine] ?? stats.ocr_engine : t("reading.noOcr")}
            </span>
          </div>
          <dl className="kv">
            <dt>{t("reading.documents")}</dt>
            <dd>{t("reading.documentsBody")}</dd>
            <dt>{t("reading.pdf")}</dt>
            <dd>{t("reading.pdfBody")}</dd>
            <dt>{t("reading.office")}</dt>
            <dd>{t("reading.officeBody")}</dd>
            <dt>{t("reading.archives")}</dt>
            <dd>{t("reading.archivesBody")}</dd>
            <dt>{t("reading.photos")}</dt>
            <dd>{t("reading.photosBody")}</dd>
            <dt>{t("reading.other")}</dt>
            <dd>{t("reading.otherBody")}</dd>
            <dt>{t("reading.indexed")}</dt>
            <dd>{stats ? t("reading.indexedBody", { files: stats.cards.toLocaleString(), size: bytes(stats.bytes) }) : "—"}</dd>
          </dl>
        </motion.section>
      </div>

      <div className="settings-grid">
        <LocalModelPanel notify={notify} />
        <LibraryDataPanel notify={notify} />
      </div>

      <div className="settings-grid">
        <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
          <div className="panel-head"><h2>{t("keys.title")}</h2></div>
          <ul className="shortcuts">
            <li><span>{t("keys.focus")}</span><span><Kbd>{platform() === "mac" ? "⌘F" : "Ctrl+F"}</Kbd></span></li>
            <li><span>{t("keys.palette")}</span><span><Kbd>{platform() === "mac" ? "⌘K" : "Ctrl+K"}</Kbd></span></li>
            <li><span>{t("keys.ask")}</span><span><Kbd>{platform() === "mac" ? "⌘J" : "Ctrl+J"}</Kbd></span></li>
            <li><span>{t("keys.quick")}</span><span><Kbd>{platform() === "mac" ? "⌘⇧Space" : "Ctrl+Shift+Space"}</Kbd></span></li>
            <li><span>{t("keys.move")}</span><span><Kbd>↑</Kbd> <Kbd>↓</Kbd></span></li>
            <li><span>{t("keys.open")}</span><span><Kbd>↵</Kbd></span></li>
            <li><span>{t("keys.close")}</span><span><Kbd>esc</Kbd></span></li>
          </ul>
        </motion.section>

        <motion.section className="panel about" variants={rowIn} initial="initial" animate="animate">
          <div className="about-mark"><Icon name="library" size={26} /></div>
          <h2>{BRAND.name}</h2>
          <p>{BRAND.positioning}</p>
          <div className="about-meta">
            <span>{t("about.version", { v: BRAND.version })}</span>
            <span>{BRAND.origin}</span>
            <span>{t("about.engine")}</span>
            <span>{t("about.cli")} <code>mnemoteca</code></span>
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
  const [busy, setBusy] = useState<"ocr" | "visual" | "text" | null>(null);
  const [langs, setLangs] = useState<string | null>(null);
  useEffect(() => { getSettings().then(s => setLangs(s.tesseract_languages)).catch(() => {}); }, []);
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

  const getModels = async (kind: "ocr" | "visual" | "text") => {
    if (unavailable || busy) return;
    onBusyChange(true); setBusy(kind);
    setNote(null);
    try {
      await downloadModels(kind, setDownload);
      await Promise.all([refresh(), onRefresh()]);
      setNote(kind === "ocr" ? "Recognizer ready. Index a shelf again to process older photos." : kind === "visual" ? "Visual model ready. Embed your photos next." : "Meaning model ready. Embed your passages next; new files are embedded as they are indexed.");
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

  const embedPassages = async () => {
    if (unavailable || busy) return;
    onBusyChange(true); setBusy("text");
    setEmbed({ done: 0, total: 0 });
    setNote(null);
    try {
      const n = await textIndex(setEmbed);
      await Promise.all([refresh(), onRefresh()]);
      setNote(n ? `${n.toLocaleString()} passage${n === 1 ? "" : "s"} can now be found by meaning.` : "Every passage already has a meaning vector.");
    } catch (e) {
      setNote(String(e));
    } finally {
      onBusyChange(false); setBusy(null);
      setEmbed(null);
    }
  };

  const saveLangs = async () => {
    if (langs === null) return;
    try {
      const saved = await setSetting("ocr.tesseract_languages", langs.trim() || "eng");
      setLangs(saved.tesseract_languages);
      setNote("Tesseract languages saved. Reindex shelves to read older photos with them.");
    } catch (e) { setNote(String(e)); }
  };

  const images = stats?.by_kind.image ?? 0;
  const textReady = Boolean(status?.text);
  const textCoverage = status && status.chunks ? Math.round((status.text_vectors / status.chunks) * 100) : 0;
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
          {embed && busy === "visual" && (
            <span className="recog-progress">
              <motion.span animate={{ width: `${embed.total ? (embed.done / embed.total) * 100 : 0}%` }} />
            </span>
          )}
        </div>

        <div className="recog-item">
          <div className="recog-head">
            <span className="recog-icon"><Icon name="sparkle" size={16} /></span>
            <div>
              <span className="recog-title">Passages by meaning</span>
              <span className="recog-sub">
                {textReady
                  ? `${(status?.text_vectors ?? 0).toLocaleString()} of ${(status?.chunks ?? 0).toLocaleString()} passages (${textCoverage}%)`
                  : "Meaning model not downloaded"}
              </span>
            </div>
            <span className={`badge ${textReady ? "" : "muted"}`}>{textReady ? "On" : "Optional"}</span>
          </div>
          <p className="recog-body">
            Find “what did my laptop cost” in an invoice that never says laptop. bge-small turns passages into meaning vectors on this device. About {status ? bytes(status.text_bytes) : "34 MB"}, downloaded once.
          </p>
          <div className="recog-actions">
            {!textReady ? (
              <button className="btn ghost sm" onClick={() => getModels("text")} disabled={busy !== null || unavailable || !status}>
                <Icon name="download" size={13} /> {busy === "text" && !embed ? `Downloading… ${pct}%` : "Download meaning model"}
              </button>
            ) : (
              <button className="btn ghost sm" onClick={embedPassages} disabled={busy !== null || unavailable || (status?.text_vectors ?? 0) >= (status?.chunks ?? 0)}>
                <Icon name="sparkle" size={13} /> {busy === "text" && embed ? `Embedding ${embed.done.toLocaleString()}/${embed.total.toLocaleString()}` : "Embed passages"}
              </button>
            )}
          </div>
          {busy === "text" && (download || embed) && (
            <span className="recog-progress">
              <motion.span animate={{ width: `${embed ? (embed.total ? (embed.done / embed.total) * 100 : 0) : pct}%` }} />
            </span>
          )}
        </div>
      </div>

      <div className="recog-langs">
        <label htmlFor="tess-langs">Tesseract languages</label>
        <input id="tess-langs" className="mono" value={langs ?? ""} placeholder="eng" spellCheck={false}
          onChange={e => setLangs(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void saveLangs(); }} onBlur={() => void saveLangs()} />
        <span>Codes joined with +, e.g. <code>eng+por+deu</code>. Each needs its language data installed. Used when the system engine and PaddleOCR find nothing.</span>
      </div>
      {note && <p className="recog-note" role="status">{note}</p>}
    </motion.section>
  );
}
