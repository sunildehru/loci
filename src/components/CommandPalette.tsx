import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { BRAND } from "../brand";
import { useFocusTrap } from "../lib/useFocusTrap";
import { palette } from "../lib/motion";
import type { Card, Shelf } from "../lib/types";
import { Icon, type IconName } from "./Icons";
import { Kbd } from "./Bits";
import { KindIcon } from "./KindIcon";
import type { View } from "./Sidebar";

type Action = {
  id: string;
  group: "Go to" | "Shelves" | "Files";
  label: string;
  sub?: string;
  icon?: IconName;
  card?: Card;
  run: () => void;
};

export function CommandPalette({
  open,
  onClose,
  shelves,
  recent,
  onOpenCard,
  onView,
  onShelf,
  onAddShelf,
}: {
  open: boolean;
  onClose: () => void;
  shelves: Shelf[];
  recent: Card[];
  onOpenCard: (c: Card) => void;
  onView: (v: View) => void;
  onShelf: (id: number | null) => void;
  onAddShelf: () => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useFocusTrap(open, panel);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      window.setTimeout(() => input.current?.focus(), 40);
    }
  }, [open]);

  const actions = useMemo<Action[]>(() => {
    const base: Action[] = [
      { id: "go-library", group: "Go to", label: "Library", icon: "library", run: () => onView("library") },
      { id: "go-search", group: "Go to", label: "Search your library", icon: "search", run: () => onView("search") },
      { id: "go-workflows", group: "Go to", label: "Workflows", sub: "Local routines and saved searches", icon: "layers", run: () => onView("workflows") },
      { id: "go-settings", group: "Go to", label: "Settings", icon: "settings", run: () => onView("settings") },
      { id: "add-shelf", group: "Go to", label: "Add a shelf…", icon: "plus", run: onAddShelf },
    ];
    for (const s of shelves) {
      base.push({
        id: `shelf-${s.id}`,
        group: "Shelves",
        label: s.name,
        sub: s.path,
        icon: "folder",
        run: () => onShelf(s.id),
      });
    }
    for (const c of recent.slice(0, 8)) {
      base.push({
        id: `card-${c.id}`,
        group: "Files",
        label: c.title,
        sub: c.path,
        card: c,
        run: () => onOpenCard(c),
      });
    }
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (a) => a.label.toLowerCase().includes(q) || (a.sub ?? "").toLowerCase().includes(q),
    );
  }, [query, shelves, recent, onView, onShelf, onAddShelf, onOpenCard]);

  useEffect(() => setIndex(0), [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => Math.max(0, Math.min(actions.length - 1, i + 1)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const action = actions[index];
        if (action) {
          action.run();
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, actions, index, onClose]);

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(".palette-item.selected")?.scrollIntoView({ block: "nearest" });
  }, [index]);

  let lastGroup = "";

  return (
    <MotionConfig reducedMotion="user"><AnimatePresence>
      {open && (
        <motion.div
          className="palette-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={onClose}
        >
          <motion.div
            ref={panel}
            className="palette"
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            variants={palette}
            initial="initial"
            animate="animate"
            exit="exit"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="palette-input">
              <Icon name="search" size={18} />
              <input
                ref={input}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search commands, shelves and files"
                placeholder="Search files, shelves, or jump somewhere…"
                spellCheck={false}
              />
              <Kbd>esc</Kbd>
            </div>
            <div className="palette-list" ref={list}>
              {actions.length === 0 && (
                <div className="palette-empty">
                  <Icon name="sparkle" size={18} />
                  <span>Nothing matches “{query}”</span>
                </div>
              )}
              {actions.map((a, i) => {
                const header = a.group !== lastGroup ? a.group : null;
                lastGroup = a.group;
                return (
                  <div key={a.id}>
                    {header && <div className="palette-group">{header}</div>}
                    <button
                      className={`palette-item ${i === index ? "selected" : ""}`}
                      onMouseEnter={() => setIndex(i)}
                      onClick={() => {
                        a.run();
                        onClose();
                      }}
                    >
                      {a.card ? (
                        <KindIcon kind={a.card.kind} path={a.card.path} size={26} thumb />
                      ) : (
                        <span className="palette-icon"><Icon name={a.icon ?? "file"} size={16} /></span>
                      )}
                      <span className="palette-text">
                        <span className="palette-label">{a.label}</span>
                        {a.sub && <span className="palette-sub">{a.sub}</span>}
                      </span>
                      {i === index && <Icon name="enter" size={14} className="palette-enter" />}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="palette-foot">
              <span><Kbd>↑</Kbd><Kbd>↓</Kbd> navigate</span>
              <span><Kbd>↵</Kbd> open</span>
              <span className="palette-brand"><Icon name="sparkle" size={12} /> {BRAND.name}</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence></MotionConfig>
  );
}
