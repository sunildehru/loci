import { useCallback, useEffect, useRef, useState } from "react";
import { onIndexProgress, runIndex } from "../lib/bridge";
import type { IndexReport, Progress } from "../lib/types";
import type { Notify } from "./useToasts";
import { t } from "../lib/i18n";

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
      notify(t("toast.busy"), t("toast.busyHint"));
      return;
    }
    try {
      const r = await runShelf(id);
      const changed = r.indexed + r.updated;
      notify(
        r.cancelled ? t("toast.scanStopped") : changed ? t(changed === 1 ? "toast.indexedOne" : "toast.indexedMany", { n: changed }) : r.errors.length ? t("toast.scanWarnings") : t("toast.upToDate"),
        [
          t("toast.skipped", { n: r.skipped }),
          t("toast.removed", { n: r.removed }),
          r.moved ? t("toast.moved", { n: r.moved }) : null,
          `${(r.duration_ms / 1000).toFixed(1)} s`,
          r.embedded ? t("toast.embedded", { n: r.embedded }) : null,
          r.errors.length ? t("toast.warnings", { n: r.errors.length }) : null,
        ].filter(Boolean).join(" · "),
        r.errors.length ? "warn" : "ok",
      );
    } catch (e) { notify(t("toast.indexFailed"), String(e), "warn"); }
  }, [othersBusy, notify, runShelf]);

  return { progress, indexingShelf, runShelf, cancel, start };
}
