import type { Transition, Variants } from "framer-motion";

export const spring: Transition = { type: "spring", stiffness: 380, damping: 34, mass: 0.9 };
export const softSpring: Transition = { type: "spring", stiffness: 240, damping: 30 };
export const ease: Transition = { duration: 0.28, ease: [0.22, 1, 0.36, 1] };

export const viewVariants: Variants = {
  initial: { opacity: 0, y: 10, filter: "blur(2px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] } },
  exit: { opacity: 0, y: -6, filter: "blur(2px)", transition: { duration: 0.18 } },
};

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
