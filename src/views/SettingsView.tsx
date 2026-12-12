import { AnimatePresence, motion } from "framer-motion";
import { Fragment } from "react";
import { ShelfRulesEditor } from "../components/ShelfRulesEditor";
import { Spine } from "../components/Spine";
import { Logo } from "../components/Logo";
import { AppearancePanel, LanguagePanel, LibraryDataPanel, LocalModelPanel, SettingsContents } from "../components/SettingsPanels";
import type { ThemePref } from "../lib/theme";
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
  indexingShelf, active, externalBusy, onBusyChange, onRefresh,
  themePref,
  onTheme, notify,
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
  themePref: ThemePref;
  onTheme: (pref: ThemePref) => void;
}) {
  const total = stats?.cards ?? 0;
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

      <div className="settings-layout">
        <SettingsContents />
        <div className="settings-pages">
          <div className="set-section" id="set-shelves">
          <motion.section className="panel" initial="initial" animate="animate" variants={{ animate: { transition: { staggerChildren: 0.05 } } }}>
            <motion.div variants={rowIn} className="panel-head">
              <h2>{t("shelves.title")}</h2>
              <span className="panel-note">{t("settings.folders", { n: shelves.length })}</span>
            </motion.div>
            <div className="settings-shelves">
              {shelves.map((s) => (
                <Fragment key={s.id}>
                <motion.div className="settings-shelf" variants={rowIn}>
                  <span className="settings-shelf-icon"><Spine shelfId={s.id} share={total ? s.cards / total : 0} tall={24} /></span>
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
          </div>
          <div className="set-section" id="set-recognition">
          <RecognitionPanel stats={stats} active={active} unavailable={indexingShelf !== null || externalBusy} onBusyChange={onBusyChange} onRefresh={onRefresh} />
          </div>
          <div className="set-section" id="set-appearance">
            <AppearancePanel pref={themePref} onChoose={onTheme} />
            <LanguagePanel />
          </div>
          <div className="set-section" id="set-ask">
            <LocalModelPanel notify={notify} />
          </div>
          <div className="set-section" id="set-data">
            <LibraryDataPanel notify={notify} />
          </div>
          <div className="set-section" id="set-privacy">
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
          </div>
          <div className="set-section" id="set-reading">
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
          <div className="set-section" id="set-keys">
            <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
              <div className="panel-head"><h2>{t("keys.title")}</h2></div>
              <ul className="shortcuts">
                <li><span>{t("keys.focus")}</span><span><Kbd>{platform() === "mac" ? "⌘F" : "Ctrl+F"}</Kbd></span></li>
                <li><span>{t("keys.palette")}</span><span><Kbd>{platform() === "mac" ? "⌘K" : "Ctrl+K"}</Kbd></span></li>
                <li><span>{t("keys.ask")}</span><span><Kbd>{platform() === "mac" ? "⌘J" : "Ctrl+J"}</Kbd></span></li>
                <li><span>{t("keys.quick")}</span><span><Kbd>{platform() === "mac" ? "⌘⇧Space" : "Ctrl+Shift+Space"}</Kbd></span></li>
                <li><span>{t("keys.move")}</span><span><Kbd>↑</Kbd> <Kbd>↓</Kbd></span></li>
                <li><span>{t("keys.open")}</span><span><Kbd>↵</Kbd></span></li>
                <li><span>{t("keys.openApp")}</span><span><Kbd>{platform() === "mac" ? "⌘↵" : "Ctrl+↵"}</Kbd></span></li>
                <li><span>{t("keys.reveal")}</span><span><Kbd>{platform() === "mac" ? "⌘⇧↵" : "Ctrl+Shift+↵"}</Kbd></span></li>
                <li><span>{t("keys.copyPath")}</span><span><Kbd>{platform() === "mac" ? "⌘⇧C" : "Ctrl+Shift+C"}</Kbd></span></li>
                <li><span>{t("keys.close")}</span><span><Kbd>esc</Kbd></span></li>
              </ul>
            </motion.section>
          </div>
          <div className="set-section" id="set-about">
            <motion.section className="panel about" variants={rowIn} initial="initial" animate="animate">
              <div className="about-mark"><Logo size={44} /></div>
              <h2>{BRAND.name}</h2>
              <p>{BRAND.positioning}</p>
              <div className="about-meta">
                <span>{t("about.version", { v: BRAND.version })}</span>
                <span>{BRAND.origin}</span>
                <span>{t("about.engine")}</span>
                <span>{t("about.cli")} <code>mnemoteca</code></span>
              </div>
              <p className="colophon">{t("about.colophon")}</p>
            </motion.section>
          </div>
        </div>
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
    try { setStatus(await modelStatus()); } catch (e) { setNote(t("recog.checkFailed", { error: String(e) })); }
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
      setNote(kind === "ocr" ? t("recog.ocrReady") : kind === "visual" ? t("recog.visualReady") : t("recog.textReady"));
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
      setNote(n ? t(n === 1 ? "recog.addedPhoto" : "recog.addedPhotos", { n }) : t("recog.noPhotos"));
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
      setNote(n ? t(n === 1 ? "recog.embeddedPassage" : "recog.embeddedPassages", { n: n.toLocaleString() }) : t("recog.allPassages"));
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
      setNote(t("recog.langsSaved"));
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
        <h2>{t("recog.title")}</h2>
        <span className="panel-note">{t("recog.note")}</span>
      </div>

      <div className="recog-grid">
        <div className="recog-item">
          <div className="recog-head">
            <span className="recog-icon"><Icon name="eye" size={16} /></span>
            <div>
              <span className="recog-title">{t("recog.ocr")}</span>
              <span className="recog-sub">
                {ocrReady
                  ? t("recog.readingWith", { engine: ENGINE_LABEL[status?.ocr_engine ?? ""] ?? status?.ocr_engine ?? "" })
                  : status ? t("recog.none") : t("recog.checking")}
              </span>
            </div>
            <span className={`badge ${ocrReady ? "" : "muted"}`}>{ocrReady ? t("recog.ready") : t("recog.optional")}</span>
          </div>
          <p className="recog-body">
            {status?.engines.includes("apple-vision")
              ? t("recog.apple")
              : status?.engines.includes("windows-media")
                ? t("recog.windows")
                : status?.ocr_engine === "tesseract" ? t("recog.tesseract")
                : t("recog.paddle")}
          </p>
          <div className="recog-actions">
            {offerPaddle ? (
              <button className="btn ghost sm" onClick={() => getModels("ocr")} disabled={busy !== null || unavailable || !status}>
                <Icon name="download" size={13} /> {busy === "ocr" ? t("recog.downloading", { pct }) : t("recog.getOcr")}
              </button>
            ) : (
              <span className="recog-foot">{ocrReady ? t("recog.ocrFoot") : t("recog.checkingLocal")}</span>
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
              <span className="recog-title">{t("recog.visual")}</span>
              <span className="recog-sub">
                {visualReady
                  ? t("recog.photosEmbedded", { done: embedded.toLocaleString(), total: images.toLocaleString() })
                  : t("recog.noVisual")}
              </span>
            </div>
            <span className={`badge ${visualReady ? "" : "muted"}`}>{visualReady ? t("recog.on") : t("recog.optional")}</span>
          </div>
          <p className="recog-body">
            {t("recog.visualBody")}
          </p>
          <div className="recog-actions">
            {!visualReady ? (
              <button className="btn ghost sm" onClick={() => getModels("visual")} disabled={busy !== null || unavailable || !status}>
                <Icon name="download" size={13} /> {busy === "visual" && !embed ? t("recog.downloading", { pct }) : t("recog.getVisual")}
              </button>
            ) : (
              <button className="btn ghost sm" onClick={embedPhotos} disabled={busy !== null || unavailable || embedded >= images}>
                <Icon name="sparkle" size={13} /> {busy === "visual" && embed ? t("recog.embedding", { done: embed.done, total: embed.total }) : t("recog.embedPhotos")}
              </button>
            )}
            {status && (
              <span className="recog-size">
                {bytes(status.visual_bytes)} {visualReady ? t("recog.installed") : t("recog.download")}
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
              <span className="recog-title">{t("recog.text")}</span>
              <span className="recog-sub">
                {textReady
                  ? t("recog.passagesEmbedded", { done: (status?.text_vectors ?? 0).toLocaleString(), total: (status?.chunks ?? 0).toLocaleString(), pct: textCoverage })
                  : t("recog.noText")}
              </span>
            </div>
            <span className={`badge ${textReady ? "" : "muted"}`}>{textReady ? t("recog.on") : t("recog.optional")}</span>
          </div>
          <p className="recog-body">
            {t("recog.textBody", { size: status ? bytes(status.text_bytes) : "34 MB" })}
          </p>
          <div className="recog-actions">
            {!textReady ? (
              <button className="btn ghost sm" onClick={() => getModels("text")} disabled={busy !== null || unavailable || !status}>
                <Icon name="download" size={13} /> {busy === "text" && !embed ? t("recog.downloading", { pct }) : t("recog.getText")}
              </button>
            ) : (
              <button className="btn ghost sm" onClick={embedPassages} disabled={busy !== null || unavailable || (status?.text_vectors ?? 0) >= (status?.chunks ?? 0)}>
                <Icon name="sparkle" size={13} /> {busy === "text" && embed ? t("recog.embedding", { done: embed.done.toLocaleString(), total: embed.total.toLocaleString() }) : t("recog.embedPassages")}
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
        <label htmlFor="tess-langs">{t("recog.langs")}</label>
        <input id="tess-langs" className="mono" value={langs ?? ""} placeholder="eng" spellCheck={false}
          onChange={e => setLangs(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void saveLangs(); }} onBlur={() => void saveLangs()} />
        <span>{t("recog.langsLead")} <code>eng+por+deu</code>. {t("recog.langsBody")}</span>
      </div>
      {note && <p className="recog-note" role="status">{note}</p>}
    </motion.section>
  );
}
