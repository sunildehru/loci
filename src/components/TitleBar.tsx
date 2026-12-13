import { MotionConfig, motion } from "framer-motion";
import type React from "react";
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
    <div className={mac ? "traffic" : "window-controls"} aria-label={t("win.controls")}>
      {mac ? <>
        <button className="light red" onClick={() => void win.close()} title={t("welcome.close")} aria-label={t("win.close")}><Icon name="close" size={10} /></button>
        <button className="light amber" onClick={() => void win.minimize()} title={t("win.minimize")} aria-label={t("win.minimizeLabel")}><svg viewBox="0 0 12 12"><path d="M3 6h6" stroke="currentColor" /></svg></button>
        <button className="light green" onClick={() => void win.toggleMaximize()} title={t("win.maximize")} aria-label={t("win.maximize")}><svg viewBox="0 0 12 12"><path d="M3 8V3h5M8 3v5H3" stroke="currentColor" fill="none" /></svg></button>
      </> : <>
        <button onClick={() => void win.minimize()} title={t("win.minimize")} aria-label={t("win.minimizeLabel")}><svg viewBox="0 0 16 16"><path d="M3 11h10" /></svg></button>
        <button onClick={() => void win.toggleMaximize()} title={t("win.maximize")} aria-label={t("win.maximize")}><svg viewBox="0 0 16 16"><rect x="3.5" y="3.5" width="9" height="9" /></svg></button>
        <button className="window-close" onClick={() => void win.close()} title={t("welcome.close")} aria-label={t("win.close")}><Icon name="close" size={16} /></button>
      </>}
    </div>
  );
  // Tauri only honours data-tauri-drag-region on the exact element pressed, and the
  // bar is nearly all children, so it starts the drag itself: a press anywhere
  // that is not a control moves the window; a double-click maximises.
  const onBarMouseDown = (e: React.MouseEvent) => {
    if (!isDesktop || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea, [role='button'], [role='switch']")) return;
    e.preventDefault();
    if (e.detail === 2) void win.toggleMaximize();
    else void win.startDragging();
  };
  return (
    <MotionConfig reducedMotion="user">
      <header onMouseDown={onBarMouseDown} className={`titlebar ${isDesktop ? mac ? "native-mac" : "native-other" : "browser-titlebar"}`} data-tauri-drag-region>
        {isDesktop && mac ? controls : !isDesktop ? <span className="sample-badge" title={t("win.sampleHint")}>{t("wf.sample")}</span> : <span />}
        <div className="titlebar-center" data-tauri-drag-region>
          <span className="titlebar-app">{BRAND.name}</span>
          <span className="titlebar-sep">/</span>
          <span className="titlebar-crumb">{crumb}</span>
        </div>
        <div className="titlebar-right">
          {indexing && <motion.span className="index-pill" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}><span className="dot pulse" /> {t("win.reading")}</motion.span>}
          <button className="tb-icon" onClick={onTheme} title={`${THEME_LABEL[themePref]()} (${t("theme.change")})`} aria-label={THEME_LABEL[themePref]()}>
            <Icon name={theme === "night" ? "moon" : "sun"} size={15} />
            {themePref === "system" && <span className="tb-auto" aria-hidden="true">A</span>}
          </button>
          <button className="tb-button" onClick={onPalette} title={t("win.paletteHint", { combo: mac ? "Cmd+K" : "Ctrl+K" })} aria-label={t("win.openPalette")}>
            <Icon name="search" size={14} /><span>{t("nav.search")}</span><Kbd>{mac ? "⌘K" : "Ctrl K"}</Kbd>
          </button>
          {isDesktop && !mac && controls}
        </div>
      </header>
    </MotionConfig>
  );
}
