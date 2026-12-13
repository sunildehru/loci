import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icons";
import { KindIcon } from "../components/KindIcon";
import { ask, isDesktop, type Answer } from "../lib/bridge";
import { homeShort } from "../lib/format";
import { listStagger, rowIn } from "../lib/motion";
import type { Kind } from "../lib/types";
import "../styles/ask.css";
import { t } from "../lib/i18n";
import scholar from "../assets/plates/rembrandt-scholar.jpg";
import { Plate } from "../components/FrontPage";
import "../styles/front-page.css";

const EXAMPLES = isDesktop
  ? ["When is the rent due?", "What did the roof quote come to?", "Which camera did I use in Lisbon?"]
  : ["What does battery storage change?", "Why local-first?", "What is the memory palace?"];

/** Split "text [2] more [1]" into text runs and citation numbers. */
export function citations(text: string): (string | number)[] {
  return text.split(/(\[\d+\])/g).filter(Boolean).map(part => {
    const m = /^\[(\d+)\]$/.exec(part);
    return m ? Number(m[1]) : part;
  });
}

export function AskView({ focusRequest, shelfId, shelfName, onOpenCard, onSearch, handoff }: {
  focusRequest: number;
  /** A question handed over from elsewhere (the palette); asked on arrival. */
  handoff?: { question: string; nonce: number } | null;
  shelfId: number | null;
  shelfName: string | null;
  /** Open a source, with the sentences quoted from it, to mark them in its text. */
  onOpenCard: (id: number, quoted: string[]) => void;
  onSearch: (query: string) => void;
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const input = useRef<HTMLTextAreaElement>(null);
  const request = useRef(0);

  useEffect(() => { input.current?.focus(); }, [focusRequest]);
  useEffect(() => {
    if (handoff?.question) void submit(handoff.question);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoff?.nonce]);

  const submit = async (q = question) => {
    const text = q.trim();
    if (!text || asking) return;
    const mine = ++request.current;
    setQuestion(text);
    setAsking(true);
    setError(null);
    setFocus(null);
    try {
      const a = await ask(text, shelfId);
      if (mine !== request.current) return;
      setAnswer(a);
      setHistory(h => [text, ...h.filter(x => x !== text)].slice(0, 6));
    } catch (e) {
      if (mine === request.current) setError(String(e));
    } finally {
      if (mine === request.current) setAsking(false);
    }
  };

  const found = answer && answer.sentences.length > 0;

  // A footnote mark leads down to its source, which lights up.
  const toSource = (n: number) => {
    setFocus(n);
    document.getElementById(`ask-source-${n}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  return (
    <div className="view ask-view">
      <header className="ask-head">
        <Plate src={scholar} ratio={760 / 1009} className="ask-plate" alt={t("ask.plateAlt")} caption={t("ask.plateCaption")} />
        <motion.p className="eyebrow" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{t("ask.eyebrow")}</motion.p>
        <motion.h1 initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          {t("ask.title.before")}<em>{t("ask.title.em")}</em>?
        </motion.h1>
        <motion.p className="lede" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.05 }}>
          {t("ask.lede")}
          {shelfName ? t("ask.within", { shelf: shelfName }) : ""}
        </motion.p>
      </header>

      <motion.form
        className={`ask-field ${asking ? "busy" : ""}`}
        onSubmit={e => { e.preventDefault(); void submit(); }}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.06, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      >
        <Icon name="ask" size={20} />
        <textarea
          ref={input}
          rows={1}
          value={question}
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(); } }}
          placeholder={t("ask.placeholder")}
          aria-label={t("ask.label")}
        />
        <button className="btn primary ask-go" type="submit" disabled={!question.trim() || asking}>
          {asking ? <span className="spinner" aria-hidden="true" /> : <Icon name="arrow-right" size={15} />}
          <span>{asking ? t("ask.reading") : t("ask.go")}</span>
        </button>
      </motion.form>

      {!answer && !asking && (
        <div className="ask-examples">
          <span className="eyebrow">{t("ask.try")}</span>
          {(history.length ? history : EXAMPLES).map(x => (
            <button key={x} className="ask-chip" onClick={() => void submit(x)}>{x}</button>
          ))}
        </div>
      )}

      {error && <p className="ask-error" role="alert">{error}</p>}

      <AnimatePresence mode="popLayout">
        {answer && !asking && (
          <motion.section key={answer.question} className="ask-result" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {found ? (
              <article className="ask-answer glass" aria-live="polite">
                <p className="eyebrow">{t("ask.fromFiles")}</p>
                <ol className="ask-quotes">
                  {answer.sentences.map((s, i) => (
                    <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 * i }}>
                      <blockquote><span className="q-open" aria-hidden="true">“</span>{s.text}<span aria-hidden="true">”</span>
                        <button className={`cite note ${focus === s.source ? "on" : ""}`} onClick={() => toSource(s.source)}
                          onMouseEnter={() => setFocus(s.source)} aria-label={t("ask.source", { n: s.source })}>{s.source}</button>
                      </blockquote>
                    </motion.li>
                  ))}
                </ol>
                {answer.generated && (
                  <div className="ask-generated">
                    <p className="eyebrow">{t("ask.summary", { model: answer.model ?? "" })}</p>
                    <p>
                      {citations(answer.generated).map((part, i) => typeof part === "number"
                        ? <button key={i} className={`cite inline ${focus === part ? "on" : ""}`} onClick={() => setFocus(part)}>{part}</button>
                        : <span key={i}>{part}</span>)}
                    </p>
                  </div>
                )}
              </article>
            ) : (
              <article className="ask-answer ask-empty">
                <span className="ask-stamp" aria-hidden="true">{t("ask.stamp")}</span>
                <p className="ask-asked">“{answer.question}”</p>
                <p className="ask-none">{t("ask.notFound")}</p>
                <p className="lede">{t("ask.notFoundHint")}</p>
                <button className="btn" onClick={() => onSearch(answer.question)}><Icon name="search" size={14} /> {t("ask.searchInstead")}</button>
              </article>
            )}

            {answer.sources.length > 0 && (
              <>
                <p className="eyebrow ask-sources-head">{found ? t("ask.sources") : t("ask.closest")}</p>
                <motion.ol className="ask-sources" variants={listStagger} initial="initial" animate="animate">
                  {answer.sources.map(s => (
                    <motion.li key={s.n} variants={rowIn} id={`ask-source-${s.n}`}>
                      <button className={`ask-source ${focus === s.n ? "on" : ""}`} onClick={() => onOpenCard(s.card_id, answer.sentences.filter(x => x.source === s.n).map(x => x.text))}
                        onMouseEnter={() => setFocus(s.n)}>
                        <span className="ask-n">{s.n}</span>
                        <KindIcon kind={s.kind as Kind} path={s.path} size={36} thumb />
                        <span className="ask-source-text">
                          <span className="ask-source-title">{s.title}</span>
                          <span className="ask-source-passage">{s.passage}</span>
                          <span className="mono ask-source-path">{homeShort(s.path)}</span>
                        </span>
                        <Icon name="arrow-right" size={14} />
                      </button>
                    </motion.li>
                  ))}
                </motion.ol>
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
