import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import {
  addToCollection,
  allTags,
  cardExtras,
  collections as listCollections,
  createCollection,
  related as fetchRelated,
  removeFromCollection,
  setNote,
  setTags,
  type Collection,
} from "../lib/bridge";
import type { Card, Hit, Kind } from "../lib/types";
import type { Notify } from "../state/useToasts";
import { Icon } from "./Icons";
import { KindIcon } from "./KindIcon";
import "../styles/curation.css";
import { t } from "../lib/i18n";

/** Normalise a typed tag the way the engine does (lowercase, dashes, no #). */
export function cleanTag(raw: string): string {
  return raw.trim().replace(/^#+/, "").toLowerCase().split(/\s+/).filter(Boolean).join("-").slice(0, 48);
}

/** Tags, a margin note, collections and related cards for one card. */
export function Curation({ card, notify, onOpenCard, onCollectionsChange }: {
  card: Card;
  notify: Notify;
  onOpenCard: (id: number, fallback?: Partial<Card>) => void;
  onCollectionsChange?: () => void;
}) {
  const [tags, setTagList] = useState<string[]>([]);
  const [note, setNoteText] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [noteState, setNoteState] = useState<"idle" | "saving" | "saved">("idle");
  const [member, setMember] = useState<number[]>([]);
  const [shelves, setShelves] = useState<Collection[]>([]);
  const [known, setKnown] = useState<string[]>([]);
  const [related, setRelated] = useState<Hit[] | null>(null);
  const [draft, setDraft] = useState("");
  const [newCollection, setNewCollection] = useState<string | null>(null);
  const live = useRef(card.id);

  useEffect(() => {
    live.current = card.id;
    setRelated(null);
    setNoteState("idle");
    setDraft("");
    Promise.all([cardExtras(card.id), listCollections(), allTags()]).then(([extras, cols, all]) => {
      if (live.current !== card.id) return;
      setTagList(extras.tags);
      setNoteText(extras.note ?? "");
      setSavedNote(extras.note ?? "");
      setMember(extras.collections);
      setShelves(cols.filter(c => !c.query));
      setKnown(all.map(([tag]) => tag));
    }).catch(e => notify(t("toast.notesFailed"), String(e), "warn"));
    fetchRelated(card.id, 5).then(r => { if (live.current === card.id) setRelated(r); }).catch(() => setRelated([]));
  }, [card.id, notify]);

  // Save the note shortly after typing stops, and on leaving the field.
  useEffect(() => {
    if (note === savedNote) return;
    const timer = window.setTimeout(() => void saveNote(), 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note]);

  const saveNote = async () => {
    if (note === savedNote) return;
    const id = card.id;
    setNoteState("saving");
    try {
      await setNote(id, note);
      if (live.current !== id) return;
      setSavedNote(note);
      setNoteState("saved");
    } catch (e) {
      setNoteState("idle");
      notify(t("toast.noteNotSaved"), String(e), "warn");
    }
  };

  const writeTags = async (next: string[]) => {
    try { setTagList(await setTags(card.id, next)); }
    catch (e) { notify(t("toast.tagsNotSaved"), String(e), "warn"); }
  };
  const addTag = (raw: string) => {
    const tag = cleanTag(raw);
    setDraft("");
    if (tag && !tags.includes(tag)) void writeTags([...tags, tag]);
  };

  const toggleCollection = async (c: Collection) => {
    const inIt = member.includes(c.id);
    try {
      if (inIt) await removeFromCollection(c.id, card.id); else await addToCollection(c.id, card.id);
      setMember(m => inIt ? m.filter(x => x !== c.id) : [...m, c.id]);
      onCollectionsChange?.();
    } catch (e) { notify(t("toast.collectionUpdateFailed"), String(e), "warn"); }
  };
  const makeCollection = async () => {
    const name = (newCollection ?? "").trim();
    setNewCollection(null);
    if (!name) return;
    try {
      const cols = await createCollection(name);
      const made = cols.find(c => c.name === name && !c.query);
      setShelves(cols.filter(c => !c.query));
      if (made) { await addToCollection(made.id, card.id); setMember(m => [...m, made.id]); }
      onCollectionsChange?.();
    } catch (e) { notify(t("toast.collectionCreateFailed"), String(e), "warn"); }
  };

  const suggestions = draft ? known.filter(tag => tag.startsWith(cleanTag(draft)) && !tags.includes(tag)).slice(0, 5) : [];

  return (
    <div className="curation">
      <section className="cur-block" aria-label={t("cur.tags")}>
        <div className="inspector-label"><span><Icon name="tag" size={12} /> {t("cur.tags")}</span></div>
        <div className="tag-field">
          <AnimatePresence initial={false}>
            {tags.map(tag => (
              <motion.span key={tag} className="tag" layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
                #{tag}
                <button aria-label={t("cur.removeTag", { tag })} onClick={() => void writeTags(tags.filter(x => x !== tag))}><Icon name="close" size={10} /></button>
              </motion.span>
            ))}
          </AnimatePresence>
          <input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if ((e.key === "Enter" || e.key === ",") && draft.trim()) { e.preventDefault(); addTag(draft); }
              else if (e.key === "Backspace" && !draft && tags.length) void writeTags(tags.slice(0, -1));
            }}
            placeholder={tags.length ? "" : t("cur.addTag")}
            aria-label={t("cur.addTagLabel")}
          />
        </div>
        {suggestions.length > 0 && (
          <div className="tag-suggest">
            {suggestions.map(tag => <button key={tag} onClick={() => addTag(tag)}>#{tag}</button>)}
          </div>
        )}
      </section>

      <section className="cur-block" aria-label={t("cur.marginLabel")}>
        <div className="inspector-label">
          <span><Icon name="pen" size={12} /> {t("cur.margin")}</span>
          <span className="inspector-meta">{noteState === "saving" ? t("cur.saving") : noteState === "saved" ? t("cur.saved") : note ? "" : t("cur.searchable")}</span>
        </div>
        <textarea
          className="margin-note"
          value={note}
          onChange={e => { setNoteText(e.target.value); setNoteState("idle"); }}
          onBlur={() => void saveNote()}
          placeholder={t("cur.notePlaceholder")}
          rows={note.split("\n").length > 2 ? 5 : 3}
          maxLength={20000}
        />
      </section>

      <section className="cur-block" aria-label={t("cur.collections")}>
        <div className="inspector-label"><span><Icon name="bookmark" size={12} /> {t("cur.collections")}</span></div>
        <div className="col-pills">
          {shelves.map(c => (
            <button key={c.id} className={`col-pill ${member.includes(c.id) ? "on" : ""}`} aria-pressed={member.includes(c.id)} onClick={() => void toggleCollection(c)}>
              {member.includes(c.id) ? <Icon name="check" size={11} /> : <Icon name="plus" size={11} />} {c.name}
            </button>
          ))}
          {newCollection === null ? (
            <button className="col-pill new" onClick={() => setNewCollection("")}><Icon name="plus" size={11} /> {t("cur.newCollection")}</button>
          ) : (
            <input className="col-new" autoFocus value={newCollection} placeholder={t("cur.nameIt")} aria-label={t("cur.newCollectionLabel")}
              onChange={e => setNewCollection(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") void makeCollection(); if (e.key === "Escape") setNewCollection(null); }}
              onBlur={() => void makeCollection()} />
          )}
        </div>
      </section>

      <section className="cur-block" aria-label={t("cur.related")}>
        <div className="inspector-label"><span><Icon name="link" size={12} /> {t("cur.related")}</span></div>
        {related === null ? (
          <div className="skeleton-stack"><div className="skeleton" style={{ width: "80%" }} /><div className="skeleton" style={{ width: "64%" }} /></div>
        ) : related.length === 0 ? (
          <p className="cur-empty">{t("cur.noRelated")}</p>
        ) : (
          <ul className="related-list">
            {related.map(h => (
              <li key={h.card_id}>
                <button onClick={() => onOpenCard(h.card_id, { title: h.title, path: h.path, kind: h.kind, ext: h.ext, shelf_id: h.shelf_id })}>
                  <KindIcon kind={h.kind as Kind} path={h.path} size={28} thumb />
                  <span className="related-title">{h.title}</span>
                  <span className="related-shelf">{h.shelf_name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
