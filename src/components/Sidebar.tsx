import { MotionConfig, motion } from "framer-motion";
import { BRAND } from "../brand";
import { platform, watchedShelves } from "../lib/bridge";
import { Fragment, useEffect, useState } from "react";
import { bytes } from "../lib/format";
import type { Shelf, Stats } from "../lib/types";
import { Icon, type IconName } from "./Icons";
import { Logo } from "./Logo";
import { t, type MessageKey } from "../lib/i18n";
import { clothFor } from "../lib/binding";
import { Spine } from "./Spine";
import { PrivacySeal } from "./PrivacySeal";
import type { CSSProperties } from "react";

export type View = "library" | "search" | "ask" | "timeline" | "collections" | "tidy" | "workflows" | "settings";

// Keys, not strings: translated at render so a language change applies.
const nav: { id: View; icon: IconName; hint: string; group: MessageKey }[] = [
  { id: "library", icon: "library", hint: "", group: "nav.group.read" },
  { id: "search", icon: "search", hint: platform() === "mac" ? "⌘F" : "Ctrl F", group: "nav.group.read" },
  { id: "ask", icon: "ask", hint: platform() === "mac" ? "⌘J" : "Ctrl J", group: "nav.group.read" },
  { id: "timeline", icon: "calendar", hint: "", group: "nav.group.browse" },
  { id: "collections", icon: "bookmark", hint: "", group: "nav.group.browse" },
  { id: "workflows", icon: "layers", hint: "", group: "nav.group.keep" },
  { id: "tidy", icon: "copies", hint: "", group: "nav.group.keep" },
];

export function Sidebar({
  view,
  shelves,
  stats,
  activeShelf,
  onView,
  onShelf,
  onAddShelf,
  badges,
}: {
  /** Small counts beside a destination: copy sets in Tidy, collections. */
  badges?: Partial<Record<View, number>>;
  view: View;
  shelves: Shelf[];
  stats: Stats | null;
  activeShelf: number | null;
  onView: (v: View) => void;
  onShelf: (id: number | null) => void;
  onAddShelf: () => void;
}) {
  const total = stats?.cards ?? 0;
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
            {first && i > 0 && <span className="nav-group" aria-hidden="true">{t(item.group)}</span>}
            <button
              aria-current={active ? "page" : undefined}
              className={`nav-item ${active ? "active" : ""}`}
              onClick={() => onView(item.id)}
              aria-description={(badges?.[item.id] ?? 0) > 0 ? t(`badge.${item.id === "tidy" ? "tidy" : "collections"}`, { n: badges?.[item.id] ?? 0 }) : undefined}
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
              <span className="nav-label">{t(`nav.${item.id}`)}</span>
              {item.hint && (hover === item.id || active) ? (
                <span className="nav-hint">{item.hint}</span>
              ) : (badges?.[item.id] ?? 0) > 0 ? (
                // Not part of the name: "Collections" stays "Collections"; the count is its description.
                <span className="nav-badge" aria-hidden="true">{badges?.[item.id]}</span>
              ) : null}
            </button>
            </Fragment>
          );
        })}
      </nav>

      <div className="sidebar-section">
        <div className="section-head">
          <span>{t("shelves.title")}</span>
          <button className="icon-btn" onClick={onAddShelf} title={t("shelves.add")} aria-label={t("shelves.add")}>
            <Icon name="plus" size={15} />
          </button>
        </div>
        <div className="shelves">
          <button
            className={`shelf-row ${activeShelf === null ? "active" : ""}`}
            onClick={() => onShelf(null)}
          >
            <span className="spines" aria-hidden="true">
              {(shelves.length ? shelves.slice(0, 3) : [{ id: 0 }, { id: 1 }, { id: 2 }]).map(s => (
                <i key={s.id} style={{ "--cloth": clothFor(s.id) } as CSSProperties} />
              ))}
            </span>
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
              <Spine shelfId={s.id} share={total ? s.cards / total : 0} />
              <span className="shelf-name">{s.name}</span>
              {watched.includes(s.id) && <span className="watch-dot" title={t("side.watching")} aria-label={t("side.watching")} />}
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
            {t(stats?.shelves === 1 ? "storage.noteOne" : "storage.note", { passages: stats?.chunks.toLocaleString() ?? 0, shelves: stats?.shelves ?? 0 })}
          </span>
          <PrivacySeal onSettings={() => onView("settings")} />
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
