import { forwardRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { Icon } from "./Icons";
import { Illustration, type IllustrationName } from "./Illustration";

export type ToastData = {
  id: number;
  title: string;
  body?: string;
  tone?: "ok" | "warn";
};

export function Toast({ toast, onDone }: { toast: ToastData | null; onDone: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(onDone, 4200);
    return () => window.clearTimeout(t);
  }, [toast, onDone]);

  return (
    <div className="toast-slot">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            className={`toast ${toast.tone === "warn" ? "warn" : ""}`}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
          >
            <span className="toast-icon">
              <Icon name={toast.tone === "warn" ? "info" : "check"} size={15} />
            </span>
            <div>
              <div className="toast-title">{toast.title}</div>
              {toast.body && <div className="toast-body">{toast.body}</div>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type EmptyProps = {
  title: string;
  body: string;
  action?: React.ReactNode;
  icon?: "sparkle" | "search";
  /** A line drawing in place of the icon. */
  art?: IllustrationName;
};

// forwardRef: AnimatePresence mode="popLayout" measures its children by ref.
export const EmptyState = forwardRef<HTMLDivElement, EmptyProps>(function EmptyState(
  { title, body, action, icon = "sparkle", art },
  ref,
) {
  return (
    <motion.div
      ref={ref}
      className="empty"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
    >
      {art ? (
        <Illustration name={art} />
      ) : (
        <div className="empty-art">
          <span className="empty-ring r1" />
          <span className="empty-ring r2" />
          <span className="empty-glyph"><Icon name={icon} size={22} /></span>
        </div>
      )}
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </motion.div>
  );
});
