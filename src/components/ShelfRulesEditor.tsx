import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { setShelfRules, shelfRules, type ShelfRules } from "../lib/bridge";
import type { Notify } from "../state/useToasts";
import { Icon } from "./Icons";
import "../styles/shelf-rules.css";
import { t } from "../lib/i18n";

/** Patterns as the user types them: one per line, blank lines and #comments dropped. */
export function parsePatterns(text: string): string[] {
  return text.split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#"));
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="rule-toggle">
      <span className="rule-text"><span>{label}</span><small>{hint}</small></span>
      <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="switch" aria-hidden="true"><span /></span>
    </label>
  );
}

export function ShelfRulesEditor({ shelfId, notify, onSaved }: { shelfId: number; notify: Notify; onSaved: () => void }) {
  const [rules, setRules] = useState<ShelfRules | null>(null);
  const [patterns, setPatterns] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    shelfRules(shelfId).then(r => { setRules(r); setPatterns(r.exclude.join("\n")); setDirty(false); })
      .catch(e => notify("Could not read this shelf's rules", String(e), "warn"));
  }, [shelfId, notify]);

  if (!rules) return <div className="skeleton" style={{ height: 160, borderRadius: 12 }} />;

  const update = (patch: Partial<ShelfRules>) => { setRules({ ...rules, ...patch }); setDirty(true); };
  const save = async () => {
    setSaving(true);
    try {
      const saved = await setShelfRules(shelfId, { ...rules, exclude: parsePatterns(patterns) });
      setRules(saved);
      setPatterns(saved.exclude.join("\n"));
      setDirty(false);
      onSaved();
      notify("Shelf rules saved", "They apply from the next scan. Changing photo privacy re-reads this shelf's photos.", "ok");
    } catch (e) { notify("Rules were not saved", String(e), "warn"); }
    finally { setSaving(false); }
  };

  return (
    <motion.div className="shelf-rules" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
      <div className="rules-cols">
        <div className="rules-col">
          <p className="rules-head"><Icon name="refresh" size={13} /> {t("rules.freshness")}</p>
          <Toggle checked={rules.watch} onChange={v => update({ watch: v })} label={t("rules.watch")} hint={t("rules.watchHint")} />
          <Toggle checked={rules.use_gitignore} onChange={v => update({ use_gitignore: v })} label={t("rules.gitignore")} hint={t("rules.gitignoreHint")} />
          <label className="rule-field">
            <span className="rule-text"><span>{t("rules.size")}</span><small>{t("rules.sizeHint")}</small></span>
            <span className="rule-number"><input type="number" min={0} max={4096} value={rules.max_file_mb}
              onChange={e => update({ max_file_mb: Math.max(0, Math.min(4096, Number(e.target.value) || 0)) })} /> MB</span>
          </label>
        </div>
        <div className="rules-col">
          <p className="rules-head"><Icon name="shield" size={13} /> {t("rules.privacy")}</p>
          <Toggle checked={rules.store_gps} onChange={v => update({ store_gps: v })} label={t("rules.gps")} hint={t("rules.gpsHint")} />
          <Toggle checked={rules.store_gps && rules.round_gps} onChange={v => update({ round_gps: v })} label={t("rules.round")} hint={t("rules.roundHint")} />
          <Toggle checked={rules.store_camera} onChange={v => update({ store_camera: v })} label={t("rules.camera")} hint={t("rules.cameraHint")} />
        </div>
      </div>
      <label className="rule-patterns">
        <span className="rule-text"><span>{t("rules.leaveOut")}</span><small>One pattern per line, relative to this shelf. <code>*.log</code> matches anywhere; <code>drafts/</code> skips a folder.</small></span>
        <textarea className="mono" rows={4} value={patterns} spellCheck={false} placeholder={"*.log\ndrafts/\nbuild/**"}
          onChange={e => { setPatterns(e.target.value); setDirty(true); }} />
      </label>
      <div className="rules-actions">
        <span>{dirty ? t("rules.unsaved") : t("rules.saved")}</span>
        <button className="btn primary sm" onClick={() => void save()} disabled={!dirty || saving}>{saving ? t("rules.saving") : t("rules.save")}</button>
      </div>
    </motion.div>
  );
}
