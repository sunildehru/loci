import { Icon } from "../components/Icons";
import { KindIcon } from "../components/KindIcon";
import { isDesktop } from "../lib/bridge";
import { homeShort } from "../lib/format";
import { KIND_LABEL, KINDS } from "../lib/types";
import { useWorkflows, type WorkflowsProps } from "../lib/useWorkflows";
import { RECIPES, recipeFor } from "../lib/workflows";
import "../styles/workflows.css";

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
          <div className="eyebrow">Your library, in motion</div>
          <h1>Workflows</h1>
          <p className="lede">Refresh files, index photos, or find a file in a chosen shelf.</p>
        </div>
        <span className="wf-mode"><Icon name={isDesktop ? "shield" : "eye"} size={14} />{isDesktop ? "On this desktop" : "Sample preview"}</span>
      </header>

      <div className="wf-environment" role="note">
        <Icon name="info" size={16} />
        <p>{isDesktop ? "Runs use your local library and installed models. Nothing is scheduled, and no model is downloaded here." : "You’re using a seeded sample library in the browser. Runs update sample data only, not files on your computer. History stays in this browser."}</p>
      </div>

      <section className="wf-recipes" aria-label="Choose a workflow recipe">
        {RECIPES.map((item, index) => (
          <button key={item.id} className={`wf-recipe ${w.recipe === item.id ? "is-selected" : ""}`} aria-pressed={w.recipe === item.id} disabled={controlsDisabled} onClick={() => w.chooseRecipe(item.id)}>
            <span className="wf-recipe-top"><span className="wf-recipe-icon"><Icon name={item.icon} size={19} /></span><span className="wf-recipe-no">0{index + 1}</span></span>
            <span className="wf-recipe-title">{item.title}</span>
            <span className="wf-recipe-description">{item.description}</span>
            <span className="wf-recipe-bottom">3 steps <Icon name="arrow-right" size={14} /></span>
          </button>
        ))}
      </section>

      <section className="wf-editor" aria-labelledby="wf-editor-title">
        <div className="wf-editor-head">
          <div><span className="wf-overline">Recipe workspace</span><h2 id="wf-editor-title">{recipe.title}</h2></div>
          <span className={`wf-status ${w.runStatus ?? "ready"}`}><span />{w.busy ? "Running" : w.runStatus ? w.runStatus[0].toUpperCase() + w.runStatus.slice(1) : "On demand"}</span>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void w.run(); }}>
          <div className="wf-config">
            <div className="wf-field">
              <label htmlFor="wf-shelf">Choose a shelf <span>Required</span></label>
              <select id="wf-shelf" value={w.shelfId ?? ""} onChange={(e) => w.setShelfId(e.target.value === "" ? null : Number(e.target.value))} disabled={controlsDisabled || !props.state} aria-describedby="wf-shelf-help">
                <option value="">Select a shelf…</option>
                {props.state?.shelves.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.cards} files</option>)}
              </select>
              <p id="wf-shelf-help" className="wf-field-help">{shelf ? homeShort(shelf.path) : props.state?.shelves.length === 0 ? "No shelves yet. Add a folder in Settings." : "No shelf is selected automatically."}</p>
            </div>
            {w.recipe === "find" ? <>
              <div className="wf-field wf-query"><label htmlFor="wf-query">Phrase or filename</label><input id="wf-query" value={w.query} onChange={(e) => w.setQuery(e.target.value)} placeholder="A phrase, a filename, a half-memory…" disabled={controlsDisabled} maxLength={500} /></div>
              <div className="wf-field wf-kind"><label htmlFor="wf-kind">File type</label><select id="wf-kind" value={w.kind ?? ""} onChange={(e) => w.setKind(e.target.value === "" ? null : e.target.value as typeof w.kind)} disabled={controlsDisabled}><option value="">All types</option>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></div>
            </> : <div className="wf-scope-note"><Icon name={w.recipe === "photos" ? "layers" : "folder"} size={18} /><div><strong>Only this shelf</strong><p>{w.recipe === "photos" ? "Process unembedded photos in this folder only, using the installed visual model. Nothing is downloaded." : "Read changes in this folder. Your original files are never modified."}</p></div></div>}
          </div>
          {w.recipe === "photos" && <div className="wf-photo-options">
            <div className="wf-model-status"><Icon name={w.models?.visual ? "check" : "info"} size={16} /><span>{w.checkingModels ? "Checking installed models…" : w.models?.visual ? `Visual model installed · ready for shelf indexing` : "Visual model not verified or not installed"}</span><button type="button" className="btn ghost sm" onClick={() => void w.checkModels()} disabled={w.busy || w.checkingModels || externallyBusy}>Check again</button><button type="button" className="btn ghost sm" onClick={props.onSettings} disabled={w.busy}>Model settings <Icon name="external" size={12} /></button></div>
            {w.modelError && <p className="wf-error" role="alert">{w.modelError}</p>}
          </div>}

          <div className="wf-flow-area">
            <span className="wf-overline">Execution plan · select a step to inspect</span>
            <ol className="wf-flow" aria-label="Workflow steps">
              {w.steps.map((s, index) => <li key={s.title} className={`wf-flow-step ${s.state} ${w.selectedStep === index ? "selected" : ""}`}><button type="button" aria-pressed={w.selectedStep === index} aria-label={`Step ${index + 1}: ${s.title}, ${s.state}`} onClick={() => w.setSelectedStep(index)}><span className="wf-step-number">{s.state === "completed" ? <Icon name="check" size={16} /> : index + 1}</span><span className="wf-step-copy"><strong>{s.title}</strong><span>{s.state === "pending" ? "Not started" : s.state[0].toUpperCase() + s.state.slice(1)}</span></span>{s.state === "running" && <span className="wf-live-dot" aria-hidden="true" />}</button></li>)}
            </ol>
            <div className="wf-step-inspector" aria-labelledby="wf-selected-step">
              <span className="wf-overline">Step {w.selectedStep + 1}</span><h3 id="wf-selected-step">{selected.title}</h3><p>{selected.detail}</p>{selected.note && <p className={`wf-step-note ${selected.state === "failed" ? "wf-error" : ""}`}>{selected.note}</p>}
            </div>
          </div>
          {w.busy && <div className="wf-progress" role="status" aria-live="polite">
            {processing && w.recipe === "refresh" ? <><progress aria-label="Shelf scan in progress" /><span>{w.scan ? `${w.scan.seen} files seen · ${w.scan.indexed} indexed · ${w.scan.skipped} skipped` : isDesktop ? "Waiting for engine progress…" : "Reading the sample shelf…"}</span>{w.scan?.current && <span className="wf-current mono">{homeShort(w.scan.current)}</span>}</> : processing && w.recipe === "photos" ? <><progress aria-label="Photos embedded" {...(visualTotal > 0 ? { value: visualDone, max: visualTotal } : {})} /><span>{visualTotal > 0 ? `${visualDone} / ${visualTotal} photos processed` : "Waiting for visual engine progress…"}</span></> : <><progress aria-label="Workflow operation in progress" /><span>{w.steps.find((s) => s.state === "running")?.title ?? "Finishing…"}</span></>}
          </div>}
          <div className="wf-run-bar">
            <div className="wf-run-hint" id="wf-run-help">{w.busy ? w.cancelRequested ? "Cancellation requested. Waiting for the engine; partial changes may be retained." : w.recipe === "refresh" ? "You can request cancellation while the shelf is being read." : w.recipe === "photos" ? "Photo indexing runs until finished; cancellation is not exposed here." : "Search is read-only and finishes when the engine responds." : w.blocked ?? "Ready when you are. Runs only when you press the button."}</div>
            <div className="wf-run-actions">{w.busy && w.recipe === "refresh" && processing && <button type="button" className="btn ghost" onClick={w.cancel} disabled={w.cancelRequested}><Icon name="stop" size={14} />{w.cancelRequested ? "Stopping…" : "Cancel scan"}</button>}<button type="submit" className="btn primary" disabled={Boolean(w.blocked) || w.checkingModels} aria-describedby="wf-run-help"><Icon name={w.busy ? "clock" : "arrow-right"} size={15} />{w.busy ? "Running…" : w.runStatus ? "Run again" : "Run workflow"}</button></div>
          </div>
        </form>
      </section>

      {w.summary && <section className={`wf-outcome ${w.runStatus === "failed" ? "is-error" : ""}`} aria-label="Workflow outcome"><Icon name={w.runStatus === "failed" ? "info" : w.runStatus === "cancelled" ? "stop" : "check"} size={18} /><div><h2>{w.runStatus === "failed" ? "Run needs attention" : w.runStatus === "cancelled" ? "Scan cancelled" : "Run result"}</h2><p role="status">{w.summary}</p>{!isDesktop && <span className="wf-field-help">Sample library result — no desktop files were processed.</span>}{w.report && w.report.errors.length > 0 && <details><summary>View {w.report.errors.length} engine errors</summary><ul>{w.report.errors.map((error, i) => <li key={i}>{error}</li>)}</ul></details>}</div></section>}
      {w.recipe === "find" && w.runStatus === "completed" && <section className="wf-results" aria-labelledby="wf-results-title"><div className="wf-section-head"><h2 id="wf-results-title">Matching files</h2><span>{w.results.length} results · {isDesktop ? "Local library" : "Sample library"}</span></div>{w.results.length === 0 ? <p className="wf-empty">No files matched. Try fewer words, another type, or refresh this shelf.</p> : <ul>{w.results.map((hit) => <li key={hit.card_id}><button onClick={() => props.onOpenCard(hit.card_id)} aria-label={`Inspect ${hit.title}`}><KindIcon kind={hit.kind} size={20} /><span className="wf-result-body"><strong>{hit.title}</strong><span>{hit.snippet || homeShort(hit.path)}</span><small>{hit.shelf_name} · {KIND_LABEL[hit.kind]}</small></span><Icon name="chevron-right" size={16} /></button></li>)}</ul>}</section>}

      <section className="wf-history" aria-labelledby="wf-history-title"><div className="wf-section-head"><h2 id="wf-history-title"><Icon name="clock" size={17} /> Recent runs</h2><span>Last 12 · metadata only</span></div><p className="wf-history-note">Local to this {isDesktop ? "app" : "browser"}. Search phrases, file paths, and result content are not saved. No runs resume automatically.</p>{w.storageWarning && <p className="wf-storage-warning" role="status"><Icon name="info" size={14} />{w.storageWarning}</p>}{w.history.length === 0 ? <div className="wf-history-empty"><Icon name="layers" size={22} /><p>Your first run starts here.</p><span>Choose a shelf and run a recipe. Its outcome will appear below.</span></div> : <ol className="wf-run-list">{w.history.map((run) => <li key={run.id}><span className={`wf-history-icon ${run.status}`}><Icon name={recipeFor(run.recipe).icon} size={16} /></span><div className="wf-history-body"><strong>{recipeFor(run.recipe).title} <span>· {run.shelfName}</span></strong><p>{run.summary}</p></div><div className="wf-history-meta"><span className={`wf-history-state ${run.status}`}>{run.status}{run.preview ? " · sample" : ""}</span><time dateTime={new Date(run.startedAt).toISOString()}>{new Date(run.startedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time></div></li>)}</ol>}</section>
    </div>
  );
}
