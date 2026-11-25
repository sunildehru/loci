import { MotionConfig, motion } from "framer-motion";
import { BRAND } from "../brand";
import { isDesktop, platform, win } from "../lib/bridge";
import { Icon } from "./Icons";
import { Kbd } from "./Bits";
import "../styles/room.css";
import { t } from "../lib/i18n";

import type { ThemePref } from "../lib/theme";

const THEME_LABEL: Record<ThemePref, () => string> = {
  system: () => t("theme.system"),
  night: () => t("theme.night"),
  light: () => t("theme.light"),
};

export function TitleBar({ crumb, indexing, onPalette, themePref, theme, onTheme }: {
  crumb: string;
  indexing: boolean;
  onPalette: () => void;
  themePref: ThemePref;
  theme: "light" | "night";
  onTheme: () => void;
}) {
  const mac = platform() === "mac";
  const controls = (
    <div className={mac ? "traffic" : "window-controls"} aria-label="Window controls">
      {mac ? <>
        <button className="light red" onClick={() => void win.close()} title="Close" aria-label="Close window"><Icon name="close" size={10} /></button>
        <button className="light amber" onClick={() => void win.minimize()} title="Minimize" aria-label="Minimize window"><svg viewBox="0 0 12 12"><path d="M3 6h6" stroke="currentColor" /></svg></button>
        <button className="light green" onClick={() => void win.toggleMaximize()} title="Toggle maximize" aria-label="Toggle maximize"><svg viewBox="0 0 12 12"><path d="M3 8V3h5M8 3v5H3" stroke="currentColor" fill="none" /></svg></button>
      </> : <>
        <button onClick={() => void win.minimize()} title="Minimize" aria-label="Minimize window"><svg viewBox="0 0 16 16"><path d="M3 11h10" /></svg></button>
        <button onClick={() => void win.toggleMaximize()} title="Toggle maximize" aria-label="Toggle maximize"><svg viewBox="0 0 16 16"><rect x="3.5" y="3.5" width="9" height="9" /></svg></button>
        <button className="window-close" onClick={() => void win.close()} title="Close" aria-label="Close window"><Icon name="close" size={16} /></button>
      </>}
    </div>
  );
  return (
    <MotionConfig reducedMotion="user">
      <header className={`titlebar ${isDesktop ? mac ? "native-mac" : "native-other" : "browser-titlebar"}`} data-tauri-drag-region>
        {isDesktop && mac ? controls : !isDesktop ? <span className="sample-badge" title="Browser preview uses sample files, not your local library">Sample library</span> : <span />}
        <div className="titlebar-center" data-tauri-drag-region>
          <span className="titlebar-app">{BRAND.name}</span>
          <span className="titlebar-sep">/</span>
          <span className="titlebar-crumb">{crumb}</span>
        </div>
        <div className="titlebar-right">
          {indexing && <motion.span className="index-pill" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}><span className="dot pulse" /> Reading shelf</motion.span>}
          <button className="tb-icon" onClick={onTheme} title={`${THEME_LABEL[themePref]()} (${t("theme.change")})`} aria-label={THEME_LABEL[themePref]()}>
            <Icon name={theme === "night" ? "moon" : "sun"} size={15} />
            {themePref === "system" && <span className="tb-auto" aria-hidden="true">A</span>}
          </button>
          <button className="tb-button" onClick={onPalette} title={`Command palette (${mac ? "Cmd" : "Ctrl"}+K)`} aria-label="Open command palette">
            <Icon name="search" size={14} /><span>Search</span><Kbd>{mac ? "⌘K" : "Ctrl K"}</Kbd>
          </button>
          {isDesktop && !mac && controls}
        </div>
      </header>
    </MotionConfig>
  );
}
