import { motion } from "framer-motion";
import { useEffect, useState } from "react";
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
import { rowIn } from "../lib/motion";
import type { Notify } from "../state/useToasts";
import { Icon } from "./Icons";
import "../styles/settings-panels.css";
import { LANGUAGES, readLocalePref, resolveLocale, setLocalePref, t, type LocalePref } from "../lib/i18n";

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
    catch (e) { notify("Not saved", String(e), "warn"); setEndpoint(s.llm_endpoint); setModel(s.llm_model); }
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
    `Mnemoteca ${diag.version} on ${diag.os}/${diag.arch}`,
    `schema ${diag.schema} · ${diag.shelves} shelves · ${diag.cards} cards · ${diag.chunks} passages · ${diag.embedded_images} photos embedded`,
    `OCR: ${diag.ocr_engines.join(", ") || "none"} · visual model: ${diag.visual_model ? "loaded" : "not loaded"} · index threads: ${diag.index_threads}`,
  ].join("\n") : "";

  const backup = async () => {
    if (!isDesktop) { notify("Backups need the desktop app", "The browser preview has no library file."); return; }
    try { const dest = await exportLibrary(); if (dest) notify("Library backed up", dest, "ok"); }
    catch (e) { notify("Backup failed", String(e), "warn"); }
  };
  const restore = async () => {
    if (!isDesktop) { notify("Restoring needs the desktop app", "The browser preview has no library file."); return; }
    try {
      const cards = await stageRestore();
      if (cards !== null) notify("Restore ready", `A backup with ${cards.toLocaleString()} cards will replace the library when you next open Mnemoteca. The current one is kept alongside.`, "ok");
    } catch (e) { notify("That backup cannot be restored", String(e), "warn"); }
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
        <button className="btn ghost" onClick={() => void openLogs().catch(e => notify("Could not open logs", String(e), "warn"))} disabled={!isDesktop}>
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
