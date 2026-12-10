import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Icon } from "../components/Icons";
import { KindIcon } from "../components/KindIcon";
import { duplicates, imageSrc, revealCard, type DuplicateGroup } from "../lib/bridge";
import { bytes, homeShort, relative } from "../lib/format";
import { listStagger, rowIn } from "../lib/motion";
import type { Card } from "../lib/types";
import type { Notify } from "../state/useToasts";
import "../styles/tidy.css";
import { t, tn } from "../lib/i18n";
import { Illustration } from "../components/Illustration";

export function TidyView({ shelfId, shelfName, revision, notify, onOpenCard }: {
  shelfId: number | null;
  shelfName: string | null;
  revision: unknown;
  notify: Notify;
  onOpenCard: (id: number, fallback?: Partial<Card>) => void;
}) {
  const [groups, setGroups] = useState<DuplicateGroup[] | null>(null);

  useEffect(() => {
    let live = true;
    setGroups(null);
    duplicates(shelfId).then(g => { if (live) setGroups(g); }).catch(e => { notify(t("toast.duplicatesFailed"), String(e), "warn"); setGroups([]); });
    return () => { live = false; };
  }, [shelfId, revision, notify]);

  const identical = groups?.filter(g => g.kind === "identical") ?? [];
  const similar = groups?.filter(g => g.kind === "similar") ?? [];
  const reclaimable = identical.reduce((n, g) => n + g.reclaimable, 0);

  return (
    <div className="view tidy-view">
      <header className="page-head">
        <div>
          <p className="eyebrow">{t("tidy.eyebrow")}{shelfName ? ` · ${shelfName}` : ""}</p>
          <h1>{t("tidy.title")}</h1>
          <p className="lede">{t("tidy.lede")}</p>
        </div>
      </header>

      {groups === null ? (
        <div className="tidy-ledger skeleton" style={{ height: 96 }} />
      ) : (
        <div className="tidy-ledger">
          <div><strong>{identical.length}</strong><span>{t("tidy.identicalSets")}</span></div>
          <div><strong>{bytes(reclaimable)}</strong><span>{t("tidy.heldByCopies")}</span></div>
          <div><strong>{similar.length}</strong><span>{t("tidy.lookalikeSets")}</span></div>
        </div>
      )}

      {groups && groups.length === 0 && (
        <div className="tidy-empty glass">
          <Illustration name="pair" />
          <p>{t("tidy.empty")}</p>
          <span>{t("tidy.emptyHint")}</span>
        </div>
      )}

      <motion.div className="tidy-groups" variants={listStagger} initial="initial" animate="animate">
        {[...identical, ...similar].map((g, i) => (
          <motion.section key={`${g.kind}-${i}`} className={`tidy-group ${g.kind}`} variants={rowIn}>
            <header>
              <span className={`tidy-kind ${g.kind}`}>
                <Icon name={g.kind === "identical" ? "copies" : "image"} size={13} />
                {g.kind === "identical" ? t("tidy.identical") : t("tidy.lookalike")}
              </span>
              <span className="tidy-count">{tn("count.files", g.cards.length)}{g.reclaimable ? ` · ${t("tidy.inCopies", { size: bytes(g.reclaimable) })}` : ""}</span>
            </header>
            <div className="tidy-members">
              {(g.cards as unknown as Card[]).map((c, j) => (
                <div key={c.id} className="tidy-member">
                  <button className="tidy-preview" onClick={() => onOpenCard(c.id, c)} aria-label={`Open ${c.title}`}>
                    {c.kind === "image" ? <img src={imageSrc(c.path)} alt="" loading="lazy" /> : <KindIcon kind={c.kind} size={46} />}
                    {j === 0 && <span className="tidy-badge">{g.kind === "identical" ? t("tidy.oldest") : t("tidy.largest")}</span>}
                  </button>
                  <span className="tidy-title">{c.title}</span>
                  <span className="mono tidy-path" title={c.path}>{homeShort(c.path)}</span>
                  <span className="tidy-facts">{bytes(c.size)} · {relative(c.modified)}</span>
                  <button className="btn sm ghost" onClick={() => revealCard(c.id).catch(() => notify(t("toast.showFailed"), c.path, "warn"))}>
                    <Icon name="folder" size={13} /> {t("tidy.show")}
                  </button>
                </div>
              ))}
            </div>
          </motion.section>
        ))}
      </motion.div>
    </div>
  );
}
