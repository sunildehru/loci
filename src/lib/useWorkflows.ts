import { libraryStorage } from "./libraryStorage";
import { useCallback, useEffect, useRef, useState } from "react";
import { isDesktop, modelStatus, onIndexProgress, onVisualProgress, search, visualIndex } from "./bridge";
import type { Hit, IndexReport, Kind, LibraryState, ModelStatus, Progress, VisualProgress } from "./types";
import { HISTORY_LIMIT, initialSteps, loadHistory, prerequisite, reportSummary, saveHistory, scopedFiles, stopSteps, transitionStep, type RecipeId, type RunMetadata, type WorkflowStep } from "./workflows";

export interface WorkflowsProps {
  state: LibraryState | null;
  onRefresh: () => Promise<void>;
  onOpenCard: (id: number) => void;
  onSettings: () => void;
  indexingShelf: number | null;
  onRunShelf: (id: number) => Promise<IndexReport>;
  onCancelShelf: () => void;
  onBusyChange: (busy: boolean) => void;
  externalBusy?: boolean;
  active?: boolean;
  progress?: Progress | null;
}
export function useWorkflows(props: WorkflowsProps) {
  const [recipe, setRecipe] = useState<RecipeId>("refresh");
  const [shelfId, setShelfId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind | null>(null);
  const [models, setModels] = useState<ModelStatus | null>(null);
  const [checkingModels, setCheckingModels] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [steps, setSteps] = useState<WorkflowStep[]>(() => initialSteps("refresh"));
  const [selectedStep, setSelectedStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [cancelRequested, setCancelRequested] = useState(false);
  const [scan, setScan] = useState<Progress | null>(null);
  const [visual, setVisual] = useState<VisualProgress | null>(null);
  const [results, setResults] = useState<Hit[]>([]);
  const [report, setReport] = useState<IndexReport | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<RunMetadata["status"] | null>(null);
  const storage = useRef(libraryStorage());
  const [loaded] = useState(() => loadHistory(storage.current));
  const [history, setHistory] = useState(loaded.runs);
  const [storageWarning, setStorageWarning] = useState(loaded.warning);
  const historyRef = useRef(history);
  const locked = useRef(false);
  const mounted = useRef(true);
  const currentProps = useRef(props);
  currentProps.current = props;
  const modelRequest = useRef(0);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; modelRequest.current++; }; }, []);
  useEffect(() => { currentProps.current.onBusyChange(busy); }, [busy]);
  const checkModels = useCallback(async () => {
    const token = ++modelRequest.current;
    setCheckingModels(true); setModelError(null);
    try {
      const status = await modelStatus();
      if (mounted.current && token === modelRequest.current) setModels(status);
    } catch (e) {
      if (mounted.current && token === modelRequest.current) { setModels(null); setModelError(`Could not check local models: ${String(e)}`); }
    } finally { if (mounted.current && token === modelRequest.current) setCheckingModels(false); }
  }, []);
  useEffect(() => { if ((props.active ?? true) && recipe === "photos") void checkModels(); }, [props.active, recipe, checkModels]);

  useEffect(() => {
    if (locked.current) return;
    setSteps(initialSteps(recipe)); setSelectedStep(0); setResults([]); setReport(null);
    setSummary(null); setRunStatus(null); setScan(null); setVisual(null);
    // Only configuration changes reset outcomes; run updates must not reset them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shelfId, query, kind]);

  function persist(next: RunMetadata[]) {
    historyRef.current = next; if (mounted.current) setHistory(next);
    const warning = saveHistory(storage.current, next);
    if (mounted.current) setStorageWarning(warning);
  }
  function chooseRecipe(id: RecipeId) {
    if (locked.current) return;
    setRecipe(id); setSteps(initialSteps(id)); setSelectedStep(0); setResults([]); setReport(null); setSummary(null); setRunStatus(null);
    setScan(null); setVisual(null); setCancelRequested(false);
  }
  const blocked = prerequisite({ recipe, state: props.state, shelfId, query, models, busy: busy || props.indexingShelf !== null || Boolean(props.externalBusy) });

  async function run() {
    if (locked.current) return;
    const p = currentProps.current;
    const reason = prerequisite({ recipe, state: p.state, shelfId, query, models, busy: p.indexingShelf !== null || Boolean(p.externalBusy) });
    if (reason) { setSummary(reason); return; }
    const shelf = p.state!.shelves.find((s) => s.id === shelfId)!;
    locked.current = true; setBusy(true); setCancelRequested(false); setResults([]); setReport(null); setSummary(null); setRunStatus("running"); setScan(null); setVisual(null);
    let currentSteps = initialSteps(recipe);
    setSteps(currentSteps);
    const startedAt = Date.now();
    const runMeta: RunMetadata = { id: `${startedAt}-${Math.random().toString(36).slice(2, 8)}`, recipe, shelfId: shelf.id, shelfName: shelf.name, startedAt, finishedAt: null, status: "running", summary: "Running", preview: !isDesktop };
    persist([runMeta, ...historyRef.current].slice(0, HISTORY_LIMIT));
    let offProgress = () => {};
    function step(index: number, state: "running" | "completed", note?: string) {
      currentSteps = transitionStep(currentSteps, index, state, note);
      if (mounted.current) { setSteps(currentSteps); if (state === "running") setSelectedStep(index); }
    }
    function finish(status: "completed" | "failed" | "cancelled", text: string) {
      if (mounted.current) { setRunStatus(status); setSummary(text); }
      persist(historyRef.current.map((r) => r.id === runMeta.id ? { ...r, status, finishedAt: Date.now(), summary: status === "failed" ? "Run failed. Review the current session for engine details." : text } : r));
    }
    try {
      step(0, "running");
      if (recipe === "photos") {
        const localModels = await modelStatus();
        if (mounted.current) setModels(localModels);
        if (!localModels.visual) throw new Error("The visual model is not installed. No download was started. Open Settings to install it explicitly.");
        step(0, "completed", "Installed visual model verified; no downloads.");
      } else {
        step(0, "completed", `${shelf.name} · ${shelf.cards} indexed files`);
      }
      step(1, "running");
      let text = "";
      if (recipe === "refresh") {
        offProgress = onIndexProgress((value) => { if (mounted.current) setScan(value); });
        const result = await p.onRunShelf(shelf.id);
        if (mounted.current) setReport(result);
        text = reportSummary(result);
        if (result.cancelled) {
          currentSteps = stopSteps(currentSteps, "cancelled", "Engine confirmed cancellation. Partial changes may have been indexed.");
          if (mounted.current) setSteps(currentSteps);
          // Even cancelled scans may have committed files; reload their real counts.
          let refreshNote = "";
          try { await p.onRefresh(); } catch { refreshNote = " Library counts could not be reloaded."; }
          finish("cancelled", `${text}. Cancelled; partial results retained.${refreshNote}`);
          return;
        }
        step(1, "completed", text);
        step(2, "running");
        await p.onRefresh();
        step(2, "completed", "Shelf counts and recent cards reloaded.");
      } else if (recipe === "photos") {
        offProgress = onVisualProgress((value) => { if (mounted.current) setVisual(value); });
        const count = await visualIndex((value) => { if (mounted.current) setVisual(value); }, shelf.id);
        text = `${count.toLocaleString()} photos embedded in ${shelf.name}${count === 0 ? " — no new embeddings created" : ""}`;
        step(1, "completed", text);
        step(2, "running");
        await p.onRefresh();
        const nextModels = await modelStatus();
        if (mounted.current) setModels(nextModels);
        step(2, "completed", "Library counts and installed model status refreshed.");
      } else {
        const hits = await search(query.trim(), 40, shelf.id, kind);
        step(1, "completed", `${hits.length} matching chunks returned.`);
        step(2, "running");
        const files = scopedFiles(hits, shelf.id, kind);
        if (mounted.current) setResults(files);
        text = `${files.length} matching ${files.length === 1 ? "file" : "files"} in ${shelf.name}${hits.length >= 40 ? " (40-chunk limit reached)" : ""}`;
        step(2, "completed", text);
      }
      finish("completed", text);
    } catch (error) {
      const message = String(error instanceof Error ? error.message : error);
      currentSteps = stopSteps(currentSteps, "failed", message);
      if (mounted.current) setSteps(currentSteps);
      finish("failed", message);
    } finally {
      offProgress(); locked.current = false;
      if (mounted.current) { setBusy(false); setCancelRequested(false); }
      else currentProps.current.onBusyChange(false);
    }
  }
  function cancel() {
    if (!locked.current || recipe !== "refresh" || cancelRequested || steps[1]?.state !== "running") return;
    try { currentProps.current.onCancelShelf(); setCancelRequested(true); }
    catch (error) { setSummary(`Cancellation request failed: ${String(error)}`); }
  }
  return { recipe, chooseRecipe, shelfId, setShelfId, query, setQuery, kind, setKind, models, checkingModels, modelError, checkModels,
    steps, selectedStep, setSelectedStep, busy, cancelRequested, scan: props.progress ?? scan, visual, results, report, summary, runStatus, history, storageWarning, blocked, run, cancel };
}
