// Theme preference: follow the OS, or pin light ("reading room by day") or
// night ("by lamplight"). Applied as data-theme on <html> before first paint.
import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "night";
export type Theme = "light" | "night";
export const THEME_KEY = "mnemoteca.theme";

export function readPref(storage: Pick<Storage, "getItem"> | null = safeStorage()): ThemePref {
  const v = storage?.getItem(THEME_KEY);
  return v === "light" || v === "night" || v === "system" ? v : "system";
}

export function resolve(pref: ThemePref, systemDark: boolean): Theme {
  if (pref === "system") return systemDark ? "night" : "light";
  return pref;
}

/** The next preference when the toggle is pressed: system → night → light → system. */
export function cycle(pref: ThemePref): ThemePref {
  return pref === "system" ? "night" : pref === "night" ? "light" : "system";
}

function safeStorage(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}

function systemDark(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches;
}

export function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(() => readPref());
  const [dark, setDark] = useState(systemDark);
  useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => setDark(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const theme = resolve(pref, dark);
  useEffect(() => apply(theme), [theme]);
  const choose = (next: ThemePref) => {
    setPref(next);
    try { safeStorage()?.setItem(THEME_KEY, next); } catch { /* preference stays for this session */ }
  };
  return { pref, theme, choose, toggle: () => choose(cycle(pref)) };
}
