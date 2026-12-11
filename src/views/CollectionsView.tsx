import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "../components/Icons";
import { KindIcon } from "../components/KindIcon";
import {
  collectionCards,
  collections as listCollections,
  createCollection,
  deleteCollection,
  removeFromCollection,
  renameCollection,
  searchFull,
  type Collection,
} from "../lib/bridge";
import { homeShort, relative } from "../lib/format";
import { listStagger, rowIn } from "../lib/motion";
import type { Card, Kind } from "../lib/types";
import type { Notify } from "../state/useToasts";
import "../styles/collections.css";
import { t } from "../lib/i18n";
import { Illustration } from "../components/Illustration";

type Member = { id: number; title: string; path: string; kind: Kind; ext: string; shelf_id: number; when: number | null };

const fromCard = (c: Card): Member => ({ id: c.id, title: c.title, path: c.path, kind: c.kind, ext: c.ext, shelf_id: c.shelf_id, when: c.modified });

export function CollectionsView({ revision, notify, onOpenCard }: {
  revision: unknown;
  notify: Notify;
  onOpenCard: (id: number, fallback?: Partial<Card>) => void;
}) {
  const [items, setItems] = useState<Collection[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [covers, setCovers] = useState<Record<number, Member[]>>({});
  const [draft, setDraft] = useState<{ name: string; query: string } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    try { setItems(await listCollections()); }
    catch (e) { notify(t("toast.collectionsFailed"), String(e), "warn"); setItems([]); }
  }, [notify]);
  useEffect(() => { void load(); }, [load, revision]);

  const membersOf = useCallback(async (c: Collection): Promise<Member[]> => {
    if (c.query) return (await searchFull(c.query, 120)).hits.map(h => ({ id: h.card_id, title: h.title, path: h.path, kind: h.kind, ext: h.ext, shelf_id: h.shelf_id, when: null }));
    return (await collectionCards(c.id)).map(fromCard);
  }, []);

  // Covers: the first four members of every collection.
  useEffect(() => {
    if (!items) return;
    let live = true;
    Promise.all(items.map(async c => [c.id, (await membersOf(c)).slice(0, 4)] as const))
      .then(pairs => { if (live) setCovers(Object.fromEntries(pairs)); })
      .catch(() => {});
    return () => { live = false; };
  }, [items, membersOf]);

  const current = items?.find(c => c.id === open) ?? null;
  useEffect(() => {
    setConfirmDelete(false);
    setRenaming(null);
    if (!current) { setMembers(null); return; }
    let live = true;
    setMembers(null);
    membersOf(current).then(m => { if (live) setMembers(m); }).catch(e => notify(t("toast.collectionFailed"), String(e), "warn"));
    return () => { live = false; };
  }, [current, membersOf, notify]);

  const create = async () => {
    if (!draft?.name.trim()) return;
    try {
      const next = await createCollection(draft.name, draft.query.trim() || null);
      setItems(next);
      const made = next.find(c => c.name === draft.name.trim());
      setDraft(null);
      if (made) setOpen(made.id);
    } catch (e) { notify(t("toast.collectionCreateFailed"), String(e), "warn"); }
  };

  return (
    <div className="view collections-view">
      <header className="page-head">
        <div>
          <p className="eyebrow">{t("collections.eyebrow")}</p>
          <h1>{t("collections.title")}</h1>
          <p className="lede">{t("collections.lede")}</p>
        </div>
        <div className="page-actions">
          <button className="btn primary" onClick={() => setDraft({ name: "", query: "" })}><Icon name="plus" size={15} /> {t("collections.new")}</button>
        </div>
      </header>

      <AnimatePresence>
        {draft && (
          <motion.form className="col-draft glass" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            onSubmit={e => { e.preventDefault(); void create(); }}>
            <input autoFocus className="col-draft-name" placeholder={t("collections.namePlaceholder")} value={draft.name}
              onChange={e => setDraft({ ...draft, name: e.target.value })} aria-label={t("collections.nameLabel")} />
            <label className="col-draft-query">
              <Icon name="bolt" size={14} />
              <input placeholder={t("collections.queryPlaceholder")} value={draft.query}
                onChange={e => setDraft({ ...draft, query: e.target.value })} aria-label={t("collections.queryLabel")} />
            </label>
            <div className="col-draft-actions">
              <span>{draft.query.trim() ? t("collections.smartHint") : t("collections.manualHint")}</span>
              <button type="button" className="btn ghost" onClick={() => setDraft(null)}>{t("collections.cancel")}</button>
              <button type="submit" className="btn primary" disabled={!draft.name.trim()}>{t("collections.create")}</button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {items === null ? (
        <div className="col-grid">{[0, 1, 2].map(i => <div key={i} className="skeleton col-skel" />)}</div>
      ) : items.length === 0 && !draft ? (
        <div className="col-empty glass">
          <Illustration name="box" />
          <p>{t("collections.empty")}</p>
          <span>{t("collections.emptyHint")}</span>
        </div>
      ) : (
        <motion.div className="col-grid" variants={listStagger} initial="initial" animate="animate">
          {items.map(c => (
            <motion.button key={c.id} variants={rowIn} className={`col-card ${open === c.id ? "on" : ""}`} onClick={() => setOpen(open === c.id ? null : c.id)}>
              <span className="col-cover">
                {(covers[c.id] ?? []).length === 0 && <span className="col-cover-empty"><Icon name={c.query ? "bolt" : "bookmark"} size={22} /></span>}
                {(covers[c.id] ?? []).map(m => <KindIcon key={m.id} kind={m.kind} path={m.path} size={64} thumb />)}
              </span>
              <span className="col-name">{c.name}</span>
              <span className="col-meta">
                {c.query ? <><Icon name="bolt" size={11} /> {c.query}</> : t(c.cards === 1 ? "collections.oneFile" : "collections.files", { n: c.cards })}
              </span>
            </motion.button>
          ))}
        </motion.div>
      )}

      <AnimatePresence mode="popLayout">
        {current && (
          <motion.section key={current.id} className="col-detail" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <div className="col-detail-head">
              {renaming === null ? (
                <h2>{current.name}</h2>
              ) : (
                <input className="col-rename" autoFocus value={renaming} onChange={e => setRenaming(e.target.value)}
                  onKeyDown={async e => {
                    if (e.key === "Escape") setRenaming(null);
                    if (e.key === "Enter" && renaming.trim()) {
                      try { setItems(await renameCollection(current.id, renaming)); setRenaming(null); }
                      catch (err) { notify(t("toast.renameFailed"), String(err), "warn"); }
                    }
                  }} aria-label={t("collections.newName")} />
              )}
              {current.query && <span className="col-smart"><Icon name="bolt" size={12} /> {current.query}</span>}
              <span className="spacer" />
              <button className="btn sm ghost" onClick={() => setRenaming(current.name)}><Icon name="pen" size={13} /> {t("collections.rename")}</button>
              {confirmDelete ? (
                <button className="btn sm danger" onClick={async () => {
                  try { setItems(await deleteCollection(current.id)); setOpen(null); notify(t("toast.collectionDeleted", { name: current.name }), t("toast.collectionDeletedBody")); }
                  catch (e) { notify(t("toast.deleteFailed"), String(e), "warn"); }
                }}><Icon name="trash" size={13} /> {t("collections.delete")}</button>
              ) : (
                <button className="btn sm ghost" onClick={() => setConfirmDelete(true)}><Icon name="trash" size={13} /></button>
              )}
            </div>
            {members === null ? (
              <div className="skeleton" style={{ height: 120, borderRadius: 14 }} />
            ) : members.length === 0 ? (
              <p className="lede">{current.query ? t("collections.smartEmpty") : t("collections.manualEmpty")}</p>
            ) : (
              <motion.ul className="col-members" variants={listStagger} initial="initial" animate="animate">
                {members.map(m => (
                  <motion.li key={m.id} variants={rowIn}>
                    <button className="col-member" onClick={() => onOpenCard(m.id, { title: m.title, path: m.path, kind: m.kind, ext: m.ext, shelf_id: m.shelf_id })}>
                      <KindIcon kind={m.kind} path={m.path} size={40} thumb />
                      <span className="col-member-text">
                        <span className="col-member-title">{m.title}</span>
                        <span className="mono">{homeShort(m.path)}</span>
                      </span>
                      {m.when !== null && <span className="col-member-when">{relative(m.when)}</span>}
                    </button>
                    {!current.query && (
                      <button className="icon-btn col-remove" aria-label={t("collections.removeMember", { title: m.title, name: current.name })} onClick={async () => {
                        try { await removeFromCollection(current.id, m.id); setMembers(ms => ms?.filter(x => x.id !== m.id) ?? null); void load(); }
                        catch (e) { notify(t("toast.removeFromFailed"), String(e), "warn"); }
                      }}><Icon name="close" size={13} /></button>
                    )}
                  </motion.li>
                ))}
              </motion.ul>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
