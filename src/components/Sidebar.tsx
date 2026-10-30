import { brand } from "../brand";
import type { Shelf } from "../lib/types";
import { LibraryIcon, PlusIcon, SearchIcon, SettingsIcon } from "./Icons";
import { Mark } from "./Mark";

export type View = "library" | "search" | "settings";

interface SidebarProps {
  view: View;
  shelves: Shelf[];
  activeShelf: number | null;
  onView: (view: View) => void;
  onShelf: (id: number) => void;
  onAddShelf: () => void;
}

export function Sidebar({ view, shelves, activeShelf, onView, onShelf, onAddShelf }: SidebarProps) {
  return (
    <aside className="rail">
      <div className="rail__brand">
        <Mark size={30} />
        <div>
          <div className="rail__name">{brand.name}</div>
          <span className="rail__tag">{brand.tagline}</span>
        </div>
      </div>

      <nav className="rail__nav" aria-label="Primary">
        <button
          className={`navitem ${view === "library" ? "navitem--active" : ""}`}
          onClick={() => onView("library")}
        >
          <LibraryIcon />
          Library
        </button>
        <button
          className={`navitem ${view === "search" ? "navitem--active" : ""}`}
          onClick={() => onView("search")}
        >
          <SearchIcon />
          Search
        </button>
        <button
          className={`navitem ${view === "settings" ? "navitem--active" : ""}`}
          onClick={() => onView("settings")}
        >
          <SettingsIcon />
          Settings
        </button>
      </nav>

      <div className="rail__label">Shelves</div>
      <div>
        {shelves.length === 0 && (
          <p style={{ padding: "0 10px", fontSize: 12.5, color: "var(--stone)", margin: 0 }}>
            No shelves yet.
          </p>
        )}
        {shelves.map((s) => (
          <button
            key={s.id}
            className={`shelf ${activeShelf === s.id ? "shelf--active" : ""}`}
            onClick={() => onShelf(s.id)}
            title={s.path}
          >
            <span className="shelf__dot" />
            <span className="shelf__name">{s.name}</span>
            <span className="shelf__count">{s.cards}</span>
          </button>
        ))}
      </div>

      <div className="rail__foot">
        <button className="btn-ghost" onClick={onAddShelf}>
          <PlusIcon size={14} />
          Add a shelf
        </button>
      </div>
    </aside>
  );
}
