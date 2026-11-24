import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { BRAND } from "../brand";
import { platform } from "../lib/bridge";
import { useFocusTrap } from "../lib/useFocusTrap";
import { Kbd } from "./Bits";
import { Icon, type IconName } from "./Icons";
import { Logo } from "./Logo";
import "../styles/welcome.css";
import { t } from "../lib/i18n";

export const WELCOMED_KEY = "mnemoteca.welcomed";

const STEPS = ["Welcome", "Your first shelf", "Finding things"] as const;

function Point({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <div className="welcome-point">
      <span className="welcome-point-icon"><Icon name={icon} size={16} /></span>
      <div><strong>{title}</strong><p>{children}</p></div>
    </div>
  );
}

/** First run: what is kept and where, a first folder, and how to find things. */
export function Welcome({ open, onAddShelf, onSettings, onClose }: {
  open: boolean;
  onAddShelf: () => void;
  onSettings: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  useFocusTrap(open, panel);
  const mod = platform() === "mac" ? "⌘" : "Ctrl+";
  const finish = () => {
    try { localStorage.setItem(WELCOMED_KEY, "1"); } catch { /* shown again next time */ }
    setStep(0);
    onClose();
  };
  // Escape skips wherever focus is: on first launch it may still be on <body>.
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finishRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="welcome-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div ref={panel} className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title"
            initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}>
            <div className="welcome-steps" aria-hidden="true">
              {STEPS.map((s, i) => <span key={s} className={i === step ? "on" : i < step ? "done" : ""} />)}
            </div>
            <AnimatePresence mode="wait">
              <motion.div key={step} className="welcome-body" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.25 }}>
                {step === 0 && (
                  <>
                    <div className="welcome-mark"><Logo size={40} /></div>
                    <h2 id="welcome-title">{t("welcome.title.before")}<em>{t("welcome.title.em")}</em>.</h2>
                    <p className="welcome-lede">{t("welcome.lede", { app: BRAND.name })}</p>
                    <div className="welcome-points">
                      <Point icon="shield" title={t("welcome.local.title")}>{t("welcome.local.body")}</Point>
                      <Point icon="eye-off" title={t("welcome.readonly.title")}>{t("welcome.readonly.body")}</Point>
                    </div>
                  </>
                )}
                {step === 1 && (
                  <>
                    <h2 id="welcome-title">{t("welcome.shelf.title")}</h2>
                    <p className="welcome-lede">A <em>shelf</em> is a folder you connect. Notes, documents, a photo archive: whatever you most often look for.</p>
                    <button className="welcome-drop" onClick={onAddShelf}>
                      <Icon name="folder" size={22} />
                      <span><strong>{t("welcome.shelf.choose")}</strong><small>{t("welcome.shelf.drag")}</small></span>
                    </button>
                    <div className="welcome-points">
                      <Point icon="refresh" title={t("welcome.watch.title")}>{t("welcome.watch.body")}</Point>
                      <Point icon="settings" title={t("welcome.rules.title")}>{t("welcome.rules.body")}</Point>
                    </div>
                  </>
                )}
                {step === 2 && (
                  <>
                    <h2 id="welcome-title">{t("welcome.find.title")}</h2>
                    <div className="welcome-keys">
                      <div><Kbd>{mod}F</Kbd><span><strong>Search</strong> words, <code>"phrases"</code>, <code>kind:pdf</code>, <code>after:2024-03</code></span></div>
                      <div><Kbd>{mod}J</Kbd><span><strong>Ask</strong> a question; answers are quoted from your files</span></div>
                      <div><Kbd>{mod}K</Kbd><span><strong>Command palette</strong> for everything else</span></div>
                    </div>
                    <div className="welcome-models">
                      <p><Icon name="sparkle" size={14} /> {t("welcome.models.lead")}</p>
                      <ul>
                        <li><strong>Meaning</strong> · about 34 MB · finds passages without shared words</li>
                        <li><strong>Photos by look</strong> · about 149 MB · “a paper receipt”, “a beach at dusk”</li>
                        <li><strong>Text in photos</strong> · built into macOS and Windows; about 13 MB elsewhere</li>
                      </ul>
                      <button className="btn sm ghost" onClick={() => { finish(); onSettings(); }}>{t("welcome.models.open")}</button>
                    </div>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
            <div className="welcome-foot">
              <button className="btn ghost" onClick={finish}>{step === STEPS.length - 1 ? t("welcome.close") : t("welcome.skip")}</button>
              <span className="spacer" />
              {step > 0 && <button className="btn" onClick={() => setStep(step - 1)}>{t("welcome.back")}</button>}
              {step < STEPS.length - 1
                ? <button className="btn primary" onClick={() => setStep(step + 1)}>{t("welcome.continue")} <Icon name="arrow-right" size={14} /></button>
                : <button className="btn primary" onClick={finish}>{t("welcome.start")} <Icon name="arrow-right" size={14} /></button>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
