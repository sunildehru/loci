import { Icon } from "../components/Icons";
import { KindIcon } from "../components/KindIcon";
import { isDesktop } from "../lib/bridge";
import { homeShort } from "../lib/format";
import { KIND_LABEL, KIND_NAME, KINDS } from "../lib/types";
import { useWorkflows, type WorkflowsProps } from "../lib/useWorkflows";
import { RECIPES, recipeFor } from "../lib/workflows";
import "../styles/workflows.css";
import { locale, t, tn } from "../lib/i18n";

export function WorkflowsView(props: WorkflowsProps) {
  const w = useWorkflows(props);
  const recipe = recipeFor(w.recipe);
  const shelf = props.state?.shelves.find((s) => s.id === w.shelfId);
  const selected = w.steps[w.selectedStep];
  const processing = w.steps[1]?.state === "running";
  const visualTotal = w.visual?.total ?? 0;
  const visualDone = Math.min(w.visual?.done ?? 0, visualTotal);
  const externallyBusy = props.indexingShelf !== null || Boolean(props.externalBusy);
  const controlsDisabled = w.busy;

  return (
    <div className="view workflows-view">
      <header className="page-head wf-page-head">
        <div>
          <div className="eyebrow">{t("wf.eyebrow")}</div>
          <h1>{t("nav.workflows")}</h1>
          <p className="lede">{t("wf.lede")}</p>
        </div>
        <span className="wf-mode"><Icon name={isDesktop ? "shield" : "eye"} size={14} />{isDesktop ? t("wf.desktop") : t("wf.preview")}</span>
      </header>

      <div className="wf-environment" role="note">
        <Icon name="info" size={16} />
        <p>{isDesktop ? t("wf.desktopNote") : t("wf.previewNote")}</p>
      </div>

      <section className="wf-recipes" aria-label={t("wf.recipes")}>
        {RECIPES.map((item, index) => (
          <button key={item.id} className={`wf-recipe ${w.recipe === item.id ? "is-selected" : ""}`} aria-pressed={w.recipe === item.id} disabled={controlsDisabled} onClick={() => w.chooseRecipe(item.id)}>
            <span className="wf-recipe-top"><span className="wf-recipe-icon"><Icon name={item.icon} size={19} /></span><span className="wf-recipe-no">0{index + 1}</span></span>
            <span className="wf-recipe-title">{item.title}</span>
            <span className="wf-recipe-description">{item.description}</span>
            <span className="wf-recipe-bottom">{t("wf.steps", { n: item.steps.length })} <Icon name="arrow-right" size={14} /></span>
          </button>
        ))}
      </section>

      <section className="wf-editor" aria-labelledby="wf-editor-title">
        <div className="wf-editor-head">
          <div><span className="wf-overline">{t("wf.workspace")}</span><h2 id="wf-editor-title">{recipe.title}</h2></div>
          <span className={`wf-status ${w.runStatus ?? "ready"}`}><span />{w.busy ? t("wf.state.running") : w.runStatus ? t(`wf.state.${w.runStatus}`) : t("wf.onDemand")}</span>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void w.run(); }}>
          <div className="wf-config">
            <div className="wf-field">
              <label htmlFor="wf-shelf">{t("wf.shelf")} <span>{t("wf.required")}</span></label>
              <select id="wf-shelf" value={w.shelfId ?? ""} onChange={(e) => w.setShelfId(e.target.value === "" ? null : Number(e.target.value))} disabled={controlsDisabled || !props.state} aria-describedby="wf-shelf-help">
                <option value="">{t("wf.selectShelf")}</option>
                {props.state?.shelves.map((s) => <option key={s.id} value={s.id}>{s.name} · {tn("count.files", s.cards)}</option>)}
              </select>
              <p id="wf-shelf-help" className="wf-field-help">{shelf ? homeShort(shelf.path) : props.state?.shelves.length === 0 ? t("wf.noShelves") : t("wf.noAuto")}</p>
            </div>
            {w.recipe === "find" ? <>
              <div className="wf-field wf-query"><label htmlFor="wf-query">{t("wf.query")}</label><input id="wf-query" value={w.query} onChange={(e) => w.setQuery(e.target.value)} placeholder={t("wf.queryPlaceholder")} disabled={controlsDisabled} maxLength={500} /></div>
              <div className="wf-field wf-kind"><label htmlFor="wf-kind">{t("wf.kind")}</label><select id="wf-kind" value={w.kind ?? ""} onChange={(e) => w.setKind(e.target.value === "" ? null : e.target.value as typeof w.kind)} disabled={controlsDisabled}><option value="">{t("wf.allKinds")}</option>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></div>
            </> : <div className="wf-scope-note"><Icon name={w.recipe === "photos" ? "layers" : "folder"} size={18} /><div><strong>{t("wf.onlyShelf")}</strong><p>{w.recipe === "photos" ? t("wf.photosScope") : t("wf.refreshScope")}</p></div></div>}
          </div>
          {w.recipe === "photos" && <div className="wf-photo-options">
            <div className="wf-model-status"><Icon name={w.models?.visual ? "check" : "info"} size={16} /><span>{w.checkingModels ? t("wf.checkingModels") : w.models?.visual ? t("wf.visualReady") : t("wf.visualMissing")}</span><button type="button" className="btn ghost sm" onClick={() => void w.checkModels()} disabled={w.busy || w.checkingModels || externallyBusy}>{t("wf.checkAgain")}</button><button type="button" className="btn ghost sm" onClick={props.onSettings} disabled={w.busy}>{t("wf.modelSettings")} <Icon name="external" size={12} /></button></div>
            {w.modelError && <p className="wf-error" role="alert">{w.modelError}</p>}
          </div>}

          <div className="wf-flow-area">
            <span className="wf-overline">{t("wf.plan")}</span>
            <ol className="wf-flow" aria-label={t("wf.stepsLabel")}>
              {w.steps.map((s, index) => <li key={s.title} className={`wf-flow-step ${s.state} ${w.selectedStep === index ? "selected" : ""}`}><button type="button" aria-pressed={w.selectedStep === index} aria-label={t("wf.stepLabel", { n: index + 1, title: s.title, state: t(`wf.state.${s.state}`) })} onClick={() => w.setSelectedStep(index)}><span className="wf-step-number">{s.state === "completed" ? <Icon name="check" size={16} /> : index + 1}</span><span className="wf-step-copy"><strong>{s.title}</strong><span>{t(`wf.state.${s.state}`)}</span></span>{s.state === "running" && <span className="wf-live-dot" aria-hidden="true" />}</button></li>)}
            </ol>
            <div className="wf-step-inspector" aria-labelledby="wf-selected-step">
              <span className="wf-overline">{t("wf.stepN", { n: w.selectedStep + 1 })}</span><h3 id="wf-selected-step">{selected.title}</h3><p>{selected.detail}</p>{selected.note && <p className={`wf-step-note ${selected.state === "failed" ? "wf-error" : ""}`}>{selected.note}</p>}
            </div>
          </div>
          {w.busy && <div className="wf-progress" role="status" aria-live="polite">
            {processing && w.recipe === "refresh" ? <><progress aria-label={t("wf.scanProgress")} /><span>{w.scan ? t("wf.scanCounts", { seen: w.scan.seen, indexed: w.scan.indexed, skipped: w.scan.skipped }) : isDesktop ? t("wf.waitEngine") : t("wf.readingSample")}</span>{w.scan?.current && <span className="wf-current mono">{homeShort(w.scan.current)}</span>}</> : processing && w.recipe === "photos" ? <><progress aria-label={t("wf.photosProgress")} {...(visualTotal > 0 ? { value: visualDone, max: visualTotal } : {})} /><span>{visualTotal > 0 ? t("wf.photoCounts", { done: visualDone, total: visualTotal }) : t("wf.waitVisual")}</span></> : <><progress aria-label={t("wf.opProgress")} /><span>{w.steps.find((s) => s.state === "running")?.title ?? t("wf.finishing")}</span></>}
          </div>}
          <div className="wf-run-bar">
            <div className="wf-run-hint" id="wf-run-help">{w.busy ? w.cancelRequested ? t("wf.hint.cancelling") : w.recipe === "refresh" ? t("wf.hint.refresh") : w.recipe === "photos" ? t("wf.hint.photos") : t("wf.hint.find") : w.blocked ?? t("wf.hint.ready")}</div>
            <div className="wf-run-actions">{w.busy && w.recipe === "refresh" && processing && <button type="button" className="btn ghost" onClick={w.cancel} disabled={w.cancelRequested}><Icon name="stop" size={14} />{w.cancelRequested ? t("wf.stopping") : t("wf.cancel")}</button>}<button type="submit" className="btn primary" disabled={Boolean(w.blocked) || w.checkingModels} aria-describedby="wf-run-help"><Icon name={w.busy ? "clock" : "arrow-right"} size={15} />{w.busy ? t("wf.running") : w.runStatus ? t("wf.again") : t("wf.run")}</button></div>
          </div>
        </form>
      </section>

      {w.summary && <section className={`wf-outcome ${w.runStatus === "failed" ? "is-error" : ""}`} aria-label={t("wf.outcome")}><Icon name={w.runStatus === "failed" ? "info" : w.runStatus === "cancelled" ? "stop" : "check"} size={18} /><div><h2>{w.runStatus === "failed" ? t("wf.attention") : w.runStatus === "cancelled" ? t("wf.cancelled") : t("wf.result")}</h2><p role="status">{w.summary}</p>{!isDesktop && <span className="wf-field-help">{t("wf.sampleResult")}</span>}{w.report && w.report.errors.length > 0 && <details><summary>{t("wf.errors", { n: w.report.errors.length })}</summary><ul>{w.report.errors.map((error, i) => <li key={i}>{error}</li>)}</ul></details>}</div></section>}
      {w.recipe === "find" && w.runStatus === "completed" && <section className="wf-results" aria-labelledby="wf-results-title"><div className="wf-section-head"><h2 id="wf-results-title">{t("wf.matches")}</h2><span>{t("wf.resultCount", { n: w.results.length, where: isDesktop ? t("wf.local") : t("wf.sample") })}</span></div>{w.results.length === 0 ? <p className="wf-empty">{t("wf.noMatches")}</p> : <ul>{w.results.map((hit) => <li key={hit.card_id}><button onClick={() => props.onOpenCard(hit.card_id)} aria-label={t("wf.inspect", { title: hit.title })}><KindIcon kind={hit.kind} size={20} /><span className="wf-result-body"><strong>{hit.title}</strong><span>{hit.snippet || homeShort(hit.path)}</span><small>{hit.shelf_name} · {KIND_NAME[hit.kind]}</small></span><Icon name="chevron-right" size={16} /></button></li>)}</ul>}</section>}

      <section className="wf-history" aria-labelledby="wf-history-title"><div className="wf-section-head"><h2 id="wf-history-title"><Icon name="clock" size={17} /> {t("wf.recent")}</h2><span>{t("wf.recentNote")}</span></div><p className="wf-history-note">{isDesktop ? t("wf.historyApp") : t("wf.historyBrowser")}</p>{w.storageWarning && <p className="wf-storage-warning" role="status"><Icon name="info" size={14} />{w.storageWarning}</p>}{w.history.length === 0 ? <div className="wf-history-empty"><Icon name="layers" size={22} /><p>{t("wf.firstRun")}</p><span>{t("wf.firstRunHint")}</span></div> : <ol className="wf-run-list">{w.history.map((run) => <li key={run.id}><span className={`wf-history-icon ${run.status}`}><Icon name={recipeFor(run.recipe).icon} size={16} /></span><div className="wf-history-body"><strong>{recipeFor(run.recipe).title} <span>· {run.shelfName}</span></strong><p>{run.summary}</p></div><div className="wf-history-meta"><span className={`wf-history-state ${run.status}`}>{run.status}{run.preview ? t("wf.sampleTag") : ""}</span><time dateTime={new Date(run.startedAt).toISOString()}>{new Date(run.startedAt).toLocaleString(locale(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time></div></li>)}</ol>}</section>
    </div>
  );
}
