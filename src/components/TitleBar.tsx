import { motion } from "framer-motion";
import { win } from "../lib/bridge";
import { Icon } from "./Icons";
import { Kbd } from "./Bits";

export function TitleBar({
  crumb,
  indexing,
  onPalette,
}: {
  crumb: string;
  indexing: boolean;
  onPalette: () => void;
}) {
  const lights = (
    <div className="traffic">
      <button className="light red" onClick={() => win.close()} title="Close">
        <svg viewBox="0 0 12 12"><path d="M3.5 3.5l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
      </button>
      <button className="light amber" onClick={() => win.minimize()} title="Minimize">
        <svg viewBox="0 0 12 12"><path d="M3 6h6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
      </button>
      <button className="light green" onClick={() => win.toggleMaximize()} title="Maximize">
        <svg viewBox="0 0 12 12"><path d="M3.6 8.4V3.6h4.8M8.4 3.6v4.8H3.6" stroke="currentColor" strokeWidth="1.1" fill="none" /></svg>
      </button>
    </div>
  );

  return (
    <header className="titlebar" data-tauri-drag-region>
      {lights}
      <div className="titlebar-center" data-tauri-drag-region>
        <span className="titlebar-app">Mnemoteca</span>
        <span className="titlebar-sep">/</span>
        <span className="titlebar-crumb">{crumb}</span>
      </div>
      <div className="titlebar-right">
        {indexing && (
          <motion.span
            className="index-pill"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <span className="dot pulse" /> Reading shelf
          </motion.span>
        )}
        <button className="tb-button" onClick={onPalette} title="Command palette">
          <Icon name="search" size={14} />
          <span>Search</span>
          <Kbd>⌘K</Kbd>
        </button>
      </div>
    </header>
  );
}
