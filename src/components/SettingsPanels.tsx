import { motion } from "framer-motion";
import type { ThemePref } from "../lib/theme";
import { useEffect, useState } from "react";
import type { MessageKey } from "../lib/i18n";
import {
  diagnostics,
  exportLibrary,
  getSettings,
  isDesktop,
  openLogs,
  setSetting,
  stageRestore,
  type AppSettings,
  type Diagnostics,
} from "../lib/bridge";
import { BRAND } from "../brand";
import { rowIn } from "../lib/motion";
import type { Notify } from "../state/useToasts";
import { Icon } from "./Icons";
import "../styles/settings-panels.css";
import "../styles/settings-book.css";
import { LANGUAGES, readLocalePref, resolveLocale, setLocalePref, t, type LocalePref } from "../lib/i18n";

/** The page's contents, numbered like a book's; the section in view is marked. */
const SECTIONS: [string, MessageKey][] = [
  ["shelves", "shelves.title"],
  ["recognition", "recog.title"],
  ["appearance", "appear.title"],
  ["ask", "llm.title"],
  ["data", "data.title"],
  ["privacy", "settings.privacy"],
  ["reading", "reading.title"],
  ["keys", "keys.title"],
  ["about", "about.title"],
];

export function SettingsContents() {
  const [current, setCurrent] = useState("shelves");
  useEffect(() => {
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(entries => {
      for (const e of entries) seen.set(e.target.id.replace("set-", ""), e.isIntersecting);
      const first = SECTIONS.find(([id]) => seen.get(id));
      if (first) setCurrent(first[0]);
    }, { rootMargin: "-10% 0px -60% 0px" });
    for (const [id] of SECTIONS) {
      const el = document.getElementById(`set-${id}`);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return (
    <nav className="settings-contents" aria-label={t("settings.contents")}>
      <p className="eyebrow">{t("settings.contents")}</p>
      <ol>
        {SECTIONS.map(([id, key], i) => (
          <li key={id}>
            <a href={`#set-${id}`} className={current === id ? "on" : ""} aria-current={current === id ? "location" : undefined}
              onClick={e => { e.preventDefault(); setCurrent(id); document.getElementById(`set-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
              <span className="toc-n">{i + 1}</span>
              <span>{t(key)}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Day, night or the system's choice, each shown as a small swatch of paper and ink. */
export function AppearancePanel({ pref, onChoose }: { pref: ThemePref; onChoose: (p: ThemePref) => void }) {
  const options: [ThemePref, MessageKey][] = [["system", "appear.system"], ["light", "appear.day"], ["night", "appear.night"]];
  return (
    <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
      <div className="panel-head"><h2>{t("appear.title")}</h2></div>
      <div className="appearance" role="radiogroup" aria-label={t("appear.title")}>
        {options.map(([value, key]) => (
          <button key={value} role="radio" aria-checked={pref === value} className={`appear-opt${pref === value ? " on" : ""}`} onClick={() => onChoose(value)}>
            <span className={`appear-swatch appear-${value}`} aria-hidden="true">
              <i /><i /><i />
            </span>
            <span>{t(key)}</span>
          </button>
        ))}
      </div>
    </motion.section>
  );
}

/** Interface language: follow the system, or pin one catalog. */
export function LanguagePanel() {
  const [pref, setPref] = useState<LocalePref>(readLocalePref);
  const systemName = LANGUAGES.find(l => l.id === resolveLocale("system"))?.name ?? "English";
  return (
    <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
      <div className="panel-head"><h2>{t("lang.title")}</h2></div>
      <label className="lang-field">
        <select aria-label={t("lang.title")} value={pref} onChange={e => { const next = e.target.value as LocalePref; setPref(next); setLocalePref(next); }}>
          <option value="system">{t("lang.system", { name: systemName })}</option>
          {LANGUAGES.map(l => <option key={l.id} value={l.id} lang={l.id}>{l.name}</option>)}
        </select>
      </label>
      <p className="panel-copy">{t("lang.note")}</p>
    </motion.section>
  );
}

/** Optional local model that writes a short summary under Ask's quotes. */
export function LocalModelPanel({ notify }: { notify: Notify }) {
  const [s, setS] = useState<AppSettings | null>(null);
  const [endpoint, setEndpoint] = useState("");
  const [model, setModel] = useState("");
  useEffect(() => {
    getSettings().then(v => { setS(v); setEndpoint(v.llm_endpoint); setModel(v.llm_model); }).catch(() => {});
  }, []);
  if (!s) return null;
  const save = async (key: string, value: string) => {
    try { const next = await setSetting(key, value); setS(next); setEndpoint(next.llm_endpoint); setModel(next.llm_model); }
    catch (e) { notify(t("toast.notSaved"), String(e), "warn"); setEndpoint(s.llm_endpoint); setModel(s.llm_model); }
  };
  return (
    <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
      <div className="panel-head">
        <h2>{t("llm.title")}</h2>
        <span className={`badge ${s.llm_enabled ? "" : "muted"}`}><Icon name="ask" size={12} /> {s.llm_enabled ? t("llm.on") : t("llm.off")}</span>
      </div>
      <p className="panel-copy">{t("llm.copy")}</p>
      <label className="rule-toggle">
        <span className="rule-text"><span>{t("llm.toggle")}</span><small>{t("llm.toggleHint")}</small></span>
        <input type="checkbox" role="switch" checked={s.llm_enabled} onChange={e => void save("llm.enabled", String(e.target.checked))} />
        <span className="switch" aria-hidden="true"><span /></span>
      </label>
      <div className="llm-fields">
        <label>{t("llm.endpoint")}<input className="mono" value={endpoint} onChange={e => setEndpoint(e.target.value)} onBlur={() => endpoint !== s.llm_endpoint && void save("llm.endpoint", endpoint)} spellCheck={false} /></label>
        <label>{t("llm.model")}<input className="mono" value={model} onChange={e => setModel(e.target.value)} onBlur={() => model !== s.llm_model && void save("llm.model", model)} spellCheck={false} /></label>
      </div>
    </motion.section>
  );
}

/** Backup, restore, diagnostics and logs. */
export function LibraryDataPanel({ notify }: { notify: Notify }) {
  const [diag, setDiag] = useState<Diagnostics | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { diagnostics().then(setDiag).catch(() => {}); }, []);

  const report = diag ? [
    `${BRAND.name} ${diag.version} on ${diag.os}/${diag.arch}`,
    `schema ${diag.schema} · ${diag.shelves} shelves · ${diag.cards} cards · ${diag.chunks} passages · ${diag.embedded_images} photos embedded`,
    `OCR: ${diag.ocr_engines.join(", ") || "none"} · visual model: ${diag.visual_model ? "loaded" : "not loaded"} · index threads: ${diag.index_threads}`,
  ].join("\n") : "";

  const backup = async () => {
    if (!isDesktop) { notify(t("toast.backupDesktop"), t("toast.noLibraryFile")); return; }
    try { const dest = await exportLibrary(); if (dest) notify(t("toast.backedUp"), dest, "ok"); }
    catch (e) { notify(t("toast.backupFailed"), String(e), "warn"); }
  };
  const restore = async () => {
    if (!isDesktop) { notify(t("toast.restoreDesktop"), t("toast.noLibraryFile")); return; }
    try {
      const cards = await stageRestore();
      if (cards !== null) notify(t("toast.restoreReady"), t("toast.restoreBody", { n: cards.toLocaleString(), app: BRAND.name }), "ok");
    } catch (e) { notify(t("toast.restoreFailed"), String(e), "warn"); }
  };

  return (
    <motion.section className="panel" variants={rowIn} initial="initial" animate="animate">
      <div className="panel-head">
        <h2>{t("data.title")}</h2>
        <span className="panel-note">{t("data.note")}</span>
      </div>
      <div className="data-actions">
        <button className="btn" onClick={() => void backup()}><Icon name="download" size={14} /> {t("data.backup")}</button>
        <button className="btn" onClick={() => void restore()}><Icon name="upload" size={14} /> {t("data.restore")}</button>
        <button className="btn ghost" onClick={() => void openLogs().catch(e => notify(t("toast.logsFailed"), String(e), "warn"))} disabled={!isDesktop}>
          <Icon name="folder" size={14} /> {t("data.logs")}
        </button>
      </div>
      <p className="panel-copy">{t("data.copy")}</p>
      {diag && (
        <div className="diag">
          <pre className="mono">{report}</pre>
          <button className="btn sm ghost" onClick={async () => {
            try { await navigator.clipboard.writeText(report); setCopied(true); window.setTimeout(() => setCopied(false), 1400); } catch { /* no clipboard */ }
          }}><Icon name={copied ? "check" : "copy"} size={13} /> {copied ? t("data.copied") : t("data.copyReport")}</button>
          <span className="diag-note">{t("data.diagNote")}</span>
        </div>
      )}
    </motion.section>
  );
}
