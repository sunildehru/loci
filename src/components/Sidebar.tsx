import { MotionConfig, motion } from "framer-motion";
import { BRAND } from "../brand";
import { platform } from "../lib/bridge";
import { Fragment, useState } from "react";
import { bytes } from "../lib/format";
import type { Shelf, Stats } from "../lib/types";
import { Icon, type IconName } from "./Icons";
import { Logo } from "./Logo";

export type View = "library" | "search" | "ask" | "timeline" | "collections" | "tidy" | "workflows" | "settings";

const nav: { id: View; label: string; icon: IconName; hint: string; group: string }[] = [
  { id: "library", label: "Library", icon: "library", hint: "", group: "Read" },
  { id: "search", label: "Search", icon: "search", hint: platform() === "mac" ? "⌘F" : "Ctrl F", group: "Read" },
  { id: "ask", label: "Ask", icon: "ask", hint: platform() === "mac" ? "⌘J" : "Ctrl J", group: "Read" },
  { id: "timeline", label: "Timeline", icon: "calendar", hint: "", group: "Browse" },
  { id: "collections", label: "Collections", icon: "bookmark", hint: "", group: "Browse" },
  { id: "workflows", label: "Workflows", icon: "layers", hint: "", group: "Keep" },
  { id: "tidy", label: "Tidy", icon: "copies", hint: "", group: "Keep" },
];

export function Sidebar({
  view,
  shelves,
  stats,
  activeShelf,
  onView,
  onShelf,
  onAddShelf,
}: {
  view: View;
  shelves: Shelf[];
  stats: Stats | null;
  activeShelf: number | null;
  onView: (v: View) => void;
  onShelf: (id: number | null) => void;
  onAddShelf: () => void;
}) {
  const [hover, setHover] = useState<string | null>(null);

  return (
    <MotionConfig reducedMotion="user">
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="brand-mark"><Logo size={26} /></span>
        <div className="brand-text">
          <span className="brand-name">{BRAND.name}</span>
          <span className="brand-tag">{BRAND.tagline}</span>
        </div>
      </div>

      <nav className="nav" aria-label="Main">
        {nav.map((item, i) => {
          const active = view === item.id;
          const first = i === 0 || nav[i - 1].group !== item.group;
          return (
            <Fragment key={item.id}>
            {first && i > 0 && <span className="nav-group" aria-hidden="true">{item.group}</span>}
            <button
              aria-current={active ? "page" : undefined}
              className={`nav-item ${active ? "active" : ""}`}
              onClick={() => onView(item.id)}
              onMouseEnter={() => setHover(item.id)}
              onMouseLeave={() => setHover(null)}
            >
              {active && (
                <motion.span
                  layoutId="nav-active"
                  className="nav-active"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                />
              )}
              <Icon name={item.icon} size={17} />
              <span className="nav-label">{item.label}</span>
              {item.hint && (hover === item.id || active) && (
                <span className="nav-hint">{item.hint}</span>
              )}
            </button>
            </Fragment>
          );
        })}
      </nav>

      <div className="sidebar-section">
        <div className="section-head">
          <span>Shelves</span>
          <button className="icon-btn" onClick={onAddShelf} title="Add a shelf" aria-label="Add a shelf">
            <Icon name="plus" size={15} />
          </button>
        </div>
        <div className="shelves">
          <button
            className={`shelf-row ${activeShelf === null ? "active" : ""}`}
            onClick={() => onShelf(null)}
          >
            <Icon name="layers" size={15} />
            <span className="shelf-name">Everything</span>
            <span className="shelf-count">{stats?.cards ?? 0}</span>
          </button>
          {shelves.map((s) => (
            <button
              key={s.id}
              className={`shelf-row ${activeShelf === s.id ? "active" : ""}`}
              onClick={() => onShelf(s.id)}
              title={s.path}
            >
              <Icon name="folder" size={15} />
              <span className="shelf-name">{s.name}</span>
              <span className="shelf-count">{s.cards}</span>
            </button>
          ))}
          {shelves.length === 0 && (
            <p className="shelf-empty">No shelves yet. Point {BRAND.name} at a folder.</p>
          )}
        </div>
      </div>

      <div className="sidebar-foot">
        <div className="storage">
          <div className="storage-line">
            <span>On this machine</span>
            <span className="storage-value">{stats ? bytes(stats.bytes) : "—"}</span>
          </div>
          <span className="storage-note">
            {stats?.chunks.toLocaleString() ?? 0} passages · {stats?.shelves ?? 0} shelves
          </span>
        </div>
        <button
          className={`nav-item small ${view === "settings" ? "active" : ""}`}
          onClick={() => onView("settings")}
        >
          {view === "settings" && (
            <motion.span layoutId="nav-active" className="nav-active" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
          )}
          <Icon name="settings" size={16} />
          <span className="nav-label">Settings</span>
        </button>
      </div>
    </aside>
    </MotionConfig>
  );
}
