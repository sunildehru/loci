// The rail: the app's whole navigation in a 64 px column, so the library
// itself gets the window. Labels appear beside each icon on hover or focus.
import { motion } from "framer-motion";
import { Bookmark, CalendarDays, Copy, LayoutGrid, MessageSquareQuote, PanelLeftClose, PanelLeftOpen, Plus, Search, SlidersHorizontal, Workflow, type LucideIcon } from "lucide-react";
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

function RailButton({ label, keys, active, badge, wide, onClick, children }: {
  label: string; keys?: string; active?: boolean; badge?: number; wide: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button className={`rail-btn${active ? " on" : ""}`} onClick={onClick} aria-label={label}
      aria-current={active ? "page" : undefined} data-tip={wide ? undefined : keys ? `${label}  ${keys}` : label}>
      {active && <motion.span layoutId="rail-on" className="rail-on" transition={{ type: "spring", stiffness: 520, damping: 40 }} />}
      {children}
      {wide && <span className="rail-label">{label}</span>}
      {wide && keys && <kbd className="rail-keys">{keys}</kbd>}
      {(badge ?? 0) > 0 && <span className="rail-badge" aria-hidden="true">{badge}</span>}
    </button>
  );
}

const WIDE_KEY = "mnemoteca.rail.wide";
function readWide(): boolean {
  try { return localStorage.getItem(WIDE_KEY) === "1"; } catch { return false; }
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
  // The rail can open into a sidebar with names; the choice is remembered.
  const [wide, setWide] = useState(readWide);
  const toggle = () => setWide(w => {
    try { if (w) localStorage.removeItem(WIDE_KEY); else localStorage.setItem(WIDE_KEY, "1"); } catch { /* session only */ }
    return !w;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") { e.preventDefault(); toggle(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    let live = true;
    watchedShelves().then(ids => { if (live) setWatched(ids); }).catch(() => {});
    return () => { live = false; };
  }, [shelves]);

  return (
    <aside className={`sidebar rail${wide ? " wide" : ""}`} aria-label={BRAND.name}>
      <button className="rail-logo" onClick={() => onView("library")} aria-label={BRAND.name} data-tip={wide ? undefined : BRAND.name}>
        <Logo size={24} />
      </button>
      {wide && <span className="rail-brand">{BRAND.name}</span>}

      <nav className="rail-nav">
        {NAV.map(item => (
          <RailButton key={item.id} label={t(`nav.${item.id}`)} keys={item.keys?.()} active={view === item.id}
            badge={badges?.[item.id]} wide={wide} onClick={() => onView(item.id)}>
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
            data-tip={wide ? undefined : `${s.name} · ${tn("count.files", s.cards)}${watched.includes(s.id) ? ` · ${t("side.watching")}` : ""}`}
            title={wide && watched.includes(s.id) ? t("side.watching") : undefined}>
            <i />
            {wide && <span className="rail-label">{s.name}</span>}
            {wide && <span className="rail-count">{s.cards}</span>}
          </button>
        ))}
        <button className="rail-shelf add" onClick={onAddShelf} aria-label={t("shelves.add")} data-tip={wide ? undefined : t("shelves.add")}>
          <Plus size={14} strokeWidth={2} />
          {wide && <span className="rail-label">{t("shelves.add")}</span>}
        </button>
      </div>

      <span className="rail-space" />
      {stats && <span className="sr-only">{t("storage.note", { passages: stats.chunks, shelves: stats.shelves })}</span>}
      <RailButton label={t("nav.settings")} active={view === "settings"} wide={wide} onClick={() => onView("settings")}>
        <SlidersHorizontal size={19} strokeWidth={1.8} />
      </RailButton>
      <RailButton label={wide ? t("rail.collapse") : t("rail.expand")} keys={`${mod()}\\`} wide={wide} onClick={toggle}>
        {wide ? <PanelLeftClose size={18} strokeWidth={1.8} /> : <PanelLeftOpen size={18} strokeWidth={1.8} />}
      </RailButton>
    </aside>
  );
}
