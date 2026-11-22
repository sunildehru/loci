import { useCallback, useEffect, useRef, useState } from "react";
import { onIndexProgress, runIndex } from "../lib/bridge";
import type { IndexReport, Progress } from "../lib/types";
import type { Notify } from "./useToasts";

/** The single active scan (native or sample), shared by every view. */
export function useIndexing(refresh: () => Promise<void>, notify: Notify, othersBusy: boolean) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [indexingShelf, setIndexingShelf] = useState<number | null>(null);
  const active = useRef<ReturnType<typeof runIndex> | null>(null);

  useEffect(() => onIndexProgress(setProgress), []);

  const runShelf = useCallback(async (shelfId: number): Promise<IndexReport> => {
    if (active.current) throw new Error("Another shelf is being indexed.");
    const run = runIndex(shelfId, setProgress);
    active.current = run;
    setIndexingShelf(shelfId);
    setProgress({ seen: 0, indexed: 0, skipped: 0, queued: 0, failed: 0, current: "" });
    try { const report = await run.done; await refresh(); return report; }
    finally { active.current = null; setProgress(null); setIndexingShelf(null); }
  }, [refresh]);

  const cancel = useCallback(() => active.current?.cancel(), []);

  const start = useCallback(async (id: number) => {
    if (othersBusy || active.current) {
      notify("Another operation is running", "Wait for it to finish before starting a new scan.");
      return;
    }
    try {
      const r = await runShelf(id);
      const changed = r.indexed + r.updated;
      notify(
        r.cancelled ? "Scan stopped" : changed ? `${changed} file${changed === 1 ? "" : "s"} indexed` : r.errors.length ? "Scan finished with warnings" : "Shelf is up to date",
        `${r.skipped} skipped · ${r.removed} removed${r.moved ? ` · ${r.moved} moved` : ""} · ${(r.duration_ms / 1000).toFixed(1)}s${r.embedded ? ` · ${r.embedded} photos embedded` : ""}${r.errors.length ? ` · ${r.errors.length} warnings` : ""}`,
        r.errors.length ? "warn" : "ok",
      );
    } catch (e) { notify("Indexing failed", String(e), "warn"); }
  }, [othersBusy, notify, runShelf]);

  return { progress, indexingShelf, runShelf, cancel, start };
}
