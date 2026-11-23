import { MotionConfig, motion } from "framer-motion";
import { BRAND } from "../brand";
import { platform, watchedShelves } from "../lib/bridge";
import { Fragment, useEffect, useState } from "react";
import { bytes } from "../lib/format";
import type { Shelf, Stats } from "../lib/types";
import { Icon, type IconName } from "./Icons";
import { Logo } from "./Logo";
import { t } from "../lib/i18n";

export type View = "library" | "search" | "ask" | "timeline" | "collections" | "tidy" | "workflows" | "settings";

const nav: { id: View; label: string; icon: IconName; hint: string; group: string }[] = [
  { id: "library", label: t("nav.library"), icon: "library", hint: "", group: t("nav.group.read") },
  { id: "search", label: t("nav.search"), icon: "search", hint: platform() === "mac" ? "⌘F" : "Ctrl F", group: t("nav.group.read") },
  { id: "ask", label: t("nav.ask"), icon: "ask", hint: platform() === "mac" ? "⌘J" : "Ctrl J", group: t("nav.group.read") },
  { id: "timeline", label: t("nav.timeline"), icon: "calendar", hint: "", group: t("nav.group.browse") },
  { id: "collections", label: t("nav.collections"), icon: "bookmark", hint: "", group: t("nav.group.browse") },
  { id: "workflows", label: t("nav.workflows"), icon: "layers", hint: "", group: t("nav.group.keep") },
  { id: "tidy", label: t("nav.tidy"), icon: "copies", hint: "", group: t("nav.group.keep") },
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
  const [watched, setWatched] = useState<number[]>([]);
  useEffect(() => {
    let live = true;
    watchedShelves().then(ids => { if (live) setWatched(ids); }).catch(() => {});
    return () => { live = false; };
  }, [shelves]);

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
          <span>{t("shelves.title")}</span>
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
            <span className="shelf-name">{t("shelves.everything")}</span>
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
              {watched.includes(s.id) && <span className="watch-dot" title="Watching for changes" aria-label="watching" />}
              <span className="shelf-count">{s.cards}</span>
            </button>
          ))}
          {shelves.length === 0 && (
            <p className="shelf-empty">{t("shelves.empty", { app: BRAND.name })}</p>
          )}
        </div>
      </div>

      <div className="sidebar-foot">
        <div className="storage">
          <div className="storage-line">
            <span>{t("storage.here")}</span>
            <span className="storage-value">{stats ? bytes(stats.bytes) : "—"}</span>
          </div>
          <span className="storage-note">
            {t("storage.note", { passages: stats?.chunks.toLocaleString() ?? 0, shelves: stats?.shelves ?? 0 })}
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
          <span className="nav-label">{t("nav.settings")}</span>
        </button>
      </div>
    </aside>
    </MotionConfig>
  );
}
