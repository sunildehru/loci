import type { Transition, Variants } from "framer-motion";

export const spring: Transition = { type: "spring", stiffness: 380, damping: 34, mass: 0.9 };
export const softSpring: Transition = { type: "spring", stiffness: 240, damping: 30 };
export const ease: Transition = { duration: 0.28, ease: [0.22, 1, 0.36, 1] };

/**
 * Views turn like pages. `custom` is the direction: 1 when moving down the
 * sidebar (forward), -1 when moving up. The new page swings in from a spine
 * on its leading edge; the old one lifts away the other way.
 */
export const viewVariants: Variants = {
  initial: (dir: number = 1) => ({
    opacity: 0,
    x: 26 * dir,
    rotateY: -7 * dir,
    transformOrigin: dir > 0 ? "0% 50%" : "100% 50%",
  }),
  animate: { opacity: 1, x: 0, rotateY: 0, transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] } },
  exit: (dir: number = 1) => ({
    opacity: 0,
    x: -14 * dir,
    rotateY: 3 * dir,
    transformOrigin: dir > 0 ? "100% 50%" : "0% 50%",
    transition: { duration: 0.2, ease: [0.4, 0, 1, 1] },
  }),
};

/** Sidebar order, which decides whether a view change turns forward or back. */
export const VIEW_ORDER = ["library", "search", "ask", "timeline", "collections", "workflows", "tidy", "settings"] as const;
export function turnDirection(from: string, to: string): 1 | -1 {
  const a = VIEW_ORDER.indexOf(from as (typeof VIEW_ORDER)[number]);
  const b = VIEW_ORDER.indexOf(to as (typeof VIEW_ORDER)[number]);
  return b < a ? -1 : 1;
}

export const listStagger: Variants = {
  initial: {},
  animate: { transition: { staggerChildren: 0.035, delayChildren: 0.05 } },
};

export const rowIn: Variants = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.34, ease: [0.22, 1, 0.36, 1] } },
};

export const inspector: Variants = {
  initial: { x: 460, opacity: 0.6 },
  animate: { x: 0, opacity: 1, transition: spring },
  exit: { x: 460, opacity: 0.6, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } },
};

export const palette: Variants = {
  initial: { opacity: 0, scale: 0.97, y: 8 },
  animate: { opacity: 1, scale: 1, y: 0, transition: softSpring },
  exit: { opacity: 0, scale: 0.985, y: 4, transition: { duration: 0.15 } },
};
