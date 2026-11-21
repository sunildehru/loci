import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { onThisDay } from "../lib/bridge";
import { listStagger, rowIn } from "../lib/motion";
import type { Card } from "../lib/types";
import { KindIcon } from "./KindIcon";
import "../styles/on-this-day.css";

const year = (c: Card) => {
  try { return new Date(((JSON.parse(c.meta || "{}").taken_at as number | undefined) ?? c.modified) * 1000).getFullYear(); }
  catch { return new Date(c.modified * 1000).getFullYear(); }
};

/** Files from today's date in earlier years. Renders nothing when there are none. */
export function OnThisDay({ revision, onOpenCard }: { revision: unknown; onOpenCard: (c: Card) => void }) {
  const [cards, setCards] = useState<Card[]>([]);
  useEffect(() => {
    let live = true;
    onThisDay(8).then(c => { if (live) setCards(c); }).catch(() => {});
    return () => { live = false; };
  }, [revision]);
  if (!cards.length) return null;
  const today = new Date().toLocaleDateString(undefined, { month: "long", day: "numeric" });
  const thisYear = new Date().getFullYear();
  return (
    <section className="otd-section" aria-label="On this day">
      <div className="story-label">
        <span>On this day</span>
        <span className="story-label-note">{today}, in earlier years</span>
      </div>
      <motion.div className="otd" variants={listStagger} initial="initial" animate="animate">
        {cards.map(c => {
          const y = year(c);
          return (
            <motion.button key={c.id} className="otd-card" variants={rowIn} onClick={() => onOpenCard(c)}>
              <span className="otd-year">{y}<small>{thisYear - y === 1 ? "a year ago" : `${thisYear - y} years ago`}</small></span>
              <KindIcon kind={c.kind} path={c.path} size={c.kind === "image" ? 120 : 40} thumb />
              <span className="otd-title">{c.title}</span>
              {c.kind !== "image" && c.excerpt && <span className="otd-excerpt">{c.excerpt}</span>}
            </motion.button>
          );
        })}
      </motion.div>
    </section>
  );
}
