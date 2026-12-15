// The launch moment: the arch mark builds itself (arch drawn, keystone set,
// volumes raised, the last one leaning), the name appears, and the library
// fades up behind it. Under a second; once per launch; a click or key skips
// it; with reduced motion it does not play at all.
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { BRAND } from "../brand";

const EASE = [0.22, 1, 0.36, 1] as const;

function reducedMotion(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}
/** Automated test browsers skip the intro, so tests never race it. */
const automated = () => typeof navigator !== "undefined" && navigator.webdriver === true;

export function Launch() {
  const [show, setShow] = useState(() => !reducedMotion() && !automated());
  useEffect(() => {
    if (!show) return;
    const done = window.setTimeout(() => setShow(false), 1150);
    const skip = () => setShow(false);
    window.addEventListener("keydown", skip, { once: true });
    window.addEventListener("pointerdown", skip, { once: true });
    return () => {
      window.clearTimeout(done);
      window.removeEventListener("keydown", skip);
      window.removeEventListener("pointerdown", skip);
    };
  }, [show]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div className="launch" aria-hidden="true" initial={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.35, ease: EASE } }}>
          <motion.div className="launch-mark" exit={{ scale: 0.92, y: -6, transition: { duration: 0.35, ease: EASE } }}>
            <svg viewBox="0 0 32 32" width="96" height="96" fill="none">
              <motion.path d="M5.5 28.5V14.5a10.5 10.5 0 0 1 21 0v14z" fill="currentColor"
                initial={{ opacity: 0 }} animate={{ opacity: 0.13 }} transition={{ delay: 0.45, duration: 0.4 }} />
              <motion.path d="M5.5 28.5V14.5a10.5 10.5 0 0 1 21 0v14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
                initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, ease: EASE }} />
              <motion.path d="M14.2 2.4h3.6l-.75 3.9h-2.1z" fill="currentColor"
                initial={{ y: -5, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.42, duration: 0.25, ease: EASE }} />
              <motion.rect x="8.2" y="14.6" width="4" height="13.9" rx="0.8" fill="currentColor" style={{ transformOrigin: "10px 28.5px" }}
                initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.5, duration: 0.3, ease: EASE }} />
              <motion.rect x="13" y="11.2" width="4" height="17.3" rx="0.8" fill="currentColor" opacity="0.82" style={{ transformOrigin: "15px 28.5px" }}
                initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.58, duration: 0.3, ease: EASE }} />
              <motion.path d="M17.95 28.5 22.35 12.4l3.1.9-4.3 15.2z" fill="currentColor" opacity="0.6" style={{ transformOrigin: "18px 28.5px" }}
                initial={{ rotate: -18, opacity: 0 }} animate={{ rotate: 0, opacity: 0.6 }} transition={{ delay: 0.68, type: "spring", stiffness: 260, damping: 14 }} />
              <motion.path d="M2.6 28.6h26.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" opacity="0.7"
                initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.15, duration: 0.4, ease: EASE }} />
            </svg>
            <motion.span className="launch-name" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.62, duration: 0.35, ease: EASE }}>
              {BRAND.name}
            </motion.span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
