import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useFocusTrap } from "../lib/useFocusTrap";
import { BRAND } from "../brand";
import { isDesktop, platform, pickFolder } from "../lib/bridge";
import { Icon } from "./Icons";

export function ShelfDialog({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, path: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useFocusTrap(open, panel);

  useEffect(() => {
    if (open) {
      setName("");
      setPath("");
      setError(null);
      setBusy(false);
      window.setTimeout(() => first.current?.focus(), 60);
    }
  }, [open]);

  const browse = async () => {
    setError(null);
    let picked: string | null;
    try { picked = await pickFolder(); } catch (e) { setError(String(e)); return; }
    if (picked) {
      setPath(picked);
      if (!name) {
        const parts = picked.replace(/\\/g, "/").split("/");
        setName(parts[parts.length - 1] || "Shelf");
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, busy]);

  const submit = async () => {
    if (busy) return;
    if (!name.trim() || !path.trim()) {
      setError("A shelf needs a name and a folder.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(name.trim(), path.trim());
      onClose();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user"><AnimatePresence>
      {open && (
        <motion.div
          className="palette-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={() => !busy && onClose()}
        >
          <motion.div
            ref={panel}
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shelf-dialog-title"
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.985, y: 6 }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); void submit(); } }}
          >
            <div className="dialog-head">
              <div>
                <h2 id="shelf-dialog-title">Add a shelf</h2>
                <p>{isDesktop ? `A folder ${BRAND.name} can read. Everything inside becomes searchable.` : "Sample library preview. Local folders can be added in the desktop app."}</p>
              </div>
              <button className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
                <Icon name="close" size={16} />
              </button>
            </div>

            <label className="field">
              <span>Name</span>
              <input
                ref={first}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Research"
                spellCheck={false}
              />
            </label>

            <label className="field">
              <span>Folder</span>
              <div className="field-row">
                <input
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  placeholder={platform() === "windows" ? "C:\\Users\\you\\Research" : platform() === "mac" ? "/Users/you/Research" : "/home/you/Research"}
                  spellCheck={false}
                />
                <button className="btn ghost" onClick={browse} type="button" disabled={busy || !isDesktop} title={!isDesktop ? "Folder browsing is available in the desktop app" : undefined}>
                  <Icon name="folder" size={14} /> Browse
                </button>
              </div>
            </label>

            <div className="dialog-note">
              <Icon name="shield" size={14} />
              <span>Read-only. Files are indexed in place and never moved or modified.</span>
            </div>

            {error && <div className="dialog-error" role="alert">{error}</div>}

            <div className="dialog-foot">
              <button className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
              <button className="btn primary" onClick={submit} disabled={busy}>
                {busy ? <span className="spinner" /> : <Icon name="plus" size={15} />}
                {busy ? "Adding…" : "Add shelf"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence></MotionConfig>
  );
}
