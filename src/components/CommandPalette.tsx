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
import { t, useLocale } from "../lib/i18n";

type Action = {
  id: string;
  group: "best" | "phrase" | "goto" | "shelves" | "files";
  label: string;
  sub?: string;
  icon?: IconName;
  card?: Card;
  run: () => void;
};

/** A phrase that reads like a question goes to Ask before Search. */
export function isQuestion(text: string): boolean {
  return /\?\s*$|^(what|when|where|who|why|how|which|did|do|does|is|are|can|was|were)\b/i.test(text.trim());
}

export function CommandPalette({
  open,
  onClose,
  shelves,
  recent,
  onOpenCard,
  onView,
  onShelf,
  onAddShelf,
  onSearch,
  onAsk,
  onTheme,
  onWelcome,
}: {
  onWelcome: () => void;
  onSearch: (q: string) => void;
  onAsk: (q: string) => void;
  onTheme: () => void;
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
      // Focus on mount (autoFocus) so typing straight after Ctrl+K is kept;
      // this re-asserts it once the entrance animation has settled.
      input.current?.focus();
    }
  }, [open]);

  const lang = useLocale();
  const actions = useMemo<Action[]>(() => {
    const base: Action[] = [
      { id: "go-library", group: "goto", label: t("nav.library"), icon: "library", run: () => onView("library") },
      { id: "go-search", group: "goto", label: t("palette.search"), icon: "search", run: () => onView("search") },
      { id: "go-ask", group: "goto", label: t("palette.ask"), sub: t("palette.askSub"), icon: "ask", run: () => onView("ask") },
      { id: "go-timeline", group: "goto", label: t("nav.timeline"), sub: t("palette.timelineSub"), icon: "calendar", run: () => onView("timeline") },
      { id: "go-collections", group: "goto", label: t("nav.collections"), icon: "bookmark", run: () => onView("collections") },
      { id: "go-tidy", group: "goto", label: t("nav.tidy"), sub: t("tidy.title"), icon: "copies", run: () => onView("tidy") },
      { id: "go-workflows", group: "goto", label: t("nav.workflows"), sub: t("palette.workflowsSub"), icon: "layers", run: () => onView("workflows") },
      { id: "theme", group: "goto", label: t("palette.theme"), sub: t("palette.themeSub"), icon: "moon", run: onTheme },
      { id: "welcome", group: "goto", label: t("palette.welcome"), icon: "info", run: onWelcome },
      { id: "go-settings", group: "goto", label: t("nav.settings"), icon: "settings", run: () => onView("settings") },
      { id: "add-shelf", group: "goto", label: t("palette.addShelf"), icon: "plus", run: onAddShelf },
    ];
    for (const s of shelves) {
      base.push({
        id: `shelf-${s.id}`,
        group: "shelves",
        label: s.name,
        sub: s.path,
        icon: "folder",
        run: () => onShelf(s.id),
      });
    }
    for (const c of recent.slice(0, 8)) {
      base.push({
        id: `card-${c.id}`,
        group: "files",
        label: c.title,
        sub: c.path,
        card: c,
        run: () => onOpenCard(c),
      });
    }
    const raw = query.trim();
    const q = raw.toLowerCase();
    if (!q) return base;
    const matches = base.filter(
      (a) => a.label.toLowerCase().includes(q) || (a.sub ?? "").toLowerCase().includes(q),
    );
    // A phrase is offered to Search and Ask (Ask first for a question). A
    // command or shelf whose *name* matches stays on top, so "welcome" or
    // "tidy" + Enter still runs the command.
    const question = isQuestion(raw);
    const phrase: Action[] = [
      { id: "do-search", group: "phrase", label: t("palette.searchFor", { q: raw }), icon: "search", run: () => onSearch(raw) },
      { id: "do-ask", group: "phrase", label: t("palette.askFor", { q: raw }), sub: t("palette.askForSub"), icon: "ask", run: () => onAsk(raw) },
    ];
    const offered = question ? phrase.reverse() : phrase;
    const named = matches.filter(a => a.group !== "files" && a.label.toLowerCase().includes(q));
    // Name matches lead under their own heading, so their usual group's heading
    // does not appear twice (once above, once below the phrase actions).
    if (named.length && !question) return [...named.map(a => ({ ...a, group: "best" as const })), ...offered, ...matches.filter(a => !named.includes(a))];
    return [...offered, ...matches];
  }, [lang, query, shelves, recent, onView, onShelf, onAddShelf, onOpenCard, onSearch, onAsk, onTheme, onWelcome]);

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
            aria-label={t("palette.label")}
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
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={t("palette.inputLabel")}
                placeholder={t("palette.placeholder")}
                spellCheck={false}
              />
              <Kbd>esc</Kbd>
            </div>
            <div className="palette-list" ref={list}>
              {actions.length === 0 && (
                <div className="palette-empty">
                  <Icon name="sparkle" size={18} />
                  <span>{t("palette.nothing", { q: query })}</span>
                </div>
              )}
              {actions.map((a, i) => {
                const header = a.group !== lastGroup ? a.group : null;
                lastGroup = a.group;
                return (
                  <div key={a.id}>
                    {header && <div className="palette-group">{t(`palette.group.${header}`)}</div>}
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
              <span><Kbd>↑</Kbd><Kbd>↓</Kbd> {t("palette.navigate")}</span>
              <span><Kbd>↵</Kbd> {t("palette.open")}</span>
              <span className="palette-brand"><Icon name="sparkle" size={12} /> {BRAND.name}</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence></MotionConfig>
  );
}
