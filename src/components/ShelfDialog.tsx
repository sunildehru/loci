import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useFocusTrap } from "../lib/useFocusTrap";
import { pickFolder } from "../lib/bridge";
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
    const picked = await pickFolder();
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
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const submit = async () => {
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
    <AnimatePresence>
      {open && (
        <motion.div
          className="palette-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={onClose}
        >
          <motion.div
            ref={panel}
            className="dialog"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.985, y: 6 }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="dialog-head">
              <div>
                <h2>Add a shelf</h2>
                <p>A folder Mnemoteca can read. Everything inside becomes searchable.</p>
              </div>
              <button className="icon-btn" onClick={onClose} aria-label="Close">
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
                  placeholder="/Users/you/Research"
                  spellCheck={false}
                />
                <button className="btn ghost" onClick={browse} type="button">
                  <Icon name="folder" size={14} /> Browse
                </button>
              </div>
            </label>

            <div className="dialog-note">
              <Icon name="shield" size={14} />
              <span>Read-only. Files are indexed in place and never moved or modified.</span>
            </div>

            {error && <div className="dialog-error">{error}</div>}

            <div className="dialog-foot">
              <button className="btn ghost" onClick={onClose}>Cancel</button>
              <button className="btn primary" onClick={submit} disabled={busy}>
                {busy ? <span className="spinner" /> : <Icon name="plus" size={15} />}
                {busy ? "Adding…" : "Add shelf"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
