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
        <h2>Ask, with a local model</h2>
        <span className={`badge ${s.llm_enabled ? "" : "muted"}`}><Icon name="ask" size={12} /> {s.llm_enabled ? "Summaries on" : "Quotes only"}</span>
      </div>
      <p className="panel-copy">
        Ask always answers with sentences quoted from your files. If you run a model on this computer
        (Ollama or compatible), it can also write a short summary from those same quoted passages, with
        citations. Only this computer’s address is accepted, so passages never leave the machine.
      </p>
      <label className="rule-toggle">
        <span className="rule-text"><span>Summarise answers with a local model</span><small>Off by default. Needs the model running.</small></span>
        <input type="checkbox" role="switch" checked={s.llm_enabled} onChange={e => void save("llm.enabled", String(e.target.checked))} />
        <span className="switch" aria-hidden="true"><span /></span>
      </label>
      <div className="llm-fields">
        <label>Endpoint<input className="mono" value={endpoint} onChange={e => setEndpoint(e.target.value)} onBlur={() => endpoint !== s.llm_endpoint && void save("llm.endpoint", endpoint)} spellCheck={false} /></label>
        <label>Model<input className="mono" value={model} onChange={e => setModel(e.target.value)} onBlur={() => model !== s.llm_model && void save("llm.model", model)} spellCheck={false} /></label>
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
        <h2>Your library’s data</h2>
        <span className="panel-note">One file: library.db</span>
      </div>
      <div className="data-actions">
        <button className="btn" onClick={() => void backup()}><Icon name="download" size={14} /> Back up…</button>
        <button className="btn" onClick={() => void restore()}><Icon name="upload" size={14} /> Restore a backup…</button>
        <button className="btn ghost" onClick={() => void openLogs().catch(e => notify("Could not open logs", String(e), "warn"))} disabled={!isDesktop}>
          <Icon name="folder" size={14} /> Open logs
        </button>
      </div>
      <p className="panel-copy">
        A backup is a consistent copy of the index, tags, notes and collections. Restoring swaps it in at the next
        launch and keeps the replaced library next to it. Your original files are never part of either.
      </p>
      {diag && (
        <div className="diag">
          <pre className="mono">{report}</pre>
          <button className="btn sm ghost" onClick={async () => {
            try { await navigator.clipboard.writeText(report); setCopied(true); window.setTimeout(() => setCopied(false), 1400); } catch { /* no clipboard */ }
          }}><Icon name={copied ? "check" : "copy"} size={13} /> {copied ? "Copied" : "Copy report"}</button>
          <span className="diag-note">Versions, counts and engines only: no paths, file names or searches.</span>
        </div>
      )}
    </motion.section>
  );
}
