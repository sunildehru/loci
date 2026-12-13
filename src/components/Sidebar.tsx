// The rail: the app's whole navigation in a 64 px column, so the library
// itself gets the window. Labels appear beside each icon on hover or focus.
import { motion } from "framer-motion";
import { Bookmark, CalendarDays, Copy, LayoutGrid, MessageSquareQuote, Plus, Search, SlidersHorizontal, Workflow, type LucideIcon } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { BRAND } from "../brand";
import { clothFor } from "../lib/binding";
import { platform, watchedShelves } from "../lib/bridge";
import { t, tn } from "../lib/i18n";
import type { Shelf, Stats } from "../lib/types";
import { Logo } from "./Logo";
import "../styles/rail.css";

export type View = "library" | "search" | "ask" | "timeline" | "collections" | "tidy" | "workflows" | "settings";

const mod = () => (platform() === "mac" ? "⌘" : "Ctrl ");
const NAV: { id: View; icon: LucideIcon; keys?: () => string }[] = [
  { id: "library", icon: LayoutGrid },
  { id: "search", icon: Search, keys: () => `${mod()}F` },
  { id: "ask", icon: MessageSquareQuote, keys: () => `${mod()}J` },
  { id: "timeline", icon: CalendarDays },
  { id: "collections", icon: Bookmark },
  { id: "tidy", icon: Copy },
  { id: "workflows", icon: Workflow },
];

function RailButton({ label, keys, active, badge, onClick, children }: {
  label: string; keys?: string; active?: boolean; badge?: number; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button className={`rail-btn${active ? " on" : ""}`} onClick={onClick} aria-label={label}
      aria-current={active ? "page" : undefined} data-tip={keys ? `${label}  ${keys}` : label}>
      {active && <motion.span layoutId="rail-on" className="rail-on" transition={{ type: "spring", stiffness: 520, damping: 40 }} />}
      {children}
      {(badge ?? 0) > 0 && <span className="rail-badge" aria-hidden="true">{badge}</span>}
    </button>
  );
}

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
  view: View;
  shelves: Shelf[];
  stats: Stats | null;
  activeShelf: number | null;
  onView: (v: View) => void;
  onShelf: (id: number | null) => void;
  onAddShelf: () => void;
  /** Small counts beside a destination: duplicate sets, collections. */
  badges?: Partial<Record<View, number>>;
}) {
  const [watched, setWatched] = useState<number[]>([]);
  useEffect(() => {
    let live = true;
    watchedShelves().then(ids => { if (live) setWatched(ids); }).catch(() => {});
    return () => { live = false; };
  }, [shelves]);

  return (
    <aside className="sidebar rail" aria-label={BRAND.name}>
      <button className="rail-logo" onClick={() => onView("library")} aria-label={BRAND.name} data-tip={BRAND.name}>
        <Logo size={24} />
      </button>

      <nav className="rail-nav">
        {NAV.map(item => (
          <RailButton key={item.id} label={t(`nav.${item.id}`)} keys={item.keys?.()} active={view === item.id}
            badge={badges?.[item.id]} onClick={() => onView(item.id)}>
            <item.icon size={19} strokeWidth={1.8} />
          </RailButton>
        ))}
      </nav>

      <div className="rail-shelves" role="group" aria-label={t("shelves.title")}>
        {shelves.map(s => (
          <button key={s.id} className={`rail-shelf${activeShelf === s.id ? " on" : ""}`}
            style={{ "--c": clothFor(s.id) } as CSSProperties}
            onClick={() => onShelf(activeShelf === s.id ? null : s.id)}
            aria-pressed={activeShelf === s.id}
            aria-label={`${s.name}, ${tn("count.files", s.cards)}`}
            data-tip={`${s.name} · ${tn("count.files", s.cards)}${watched.includes(s.id) ? ` · ${t("side.watching")}` : ""}`}>
            <i />
          </button>
        ))}
        <button className="rail-shelf add" onClick={onAddShelf} aria-label={t("shelves.add")} data-tip={t("shelves.add")}>
          <Plus size={14} strokeWidth={2} />
        </button>
      </div>

      <span className="rail-space" />
      {stats && <span className="sr-only">{t("storage.note", { passages: stats.chunks, shelves: stats.shelves })}</span>}
      <RailButton label={t("nav.settings")} active={view === "settings"} onClick={() => onView("settings")}>
        <SlidersHorizontal size={19} strokeWidth={1.8} />
      </RailButton>
    </aside>
  );
}
