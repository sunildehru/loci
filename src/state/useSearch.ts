import { useEffect, useState } from "react";
import { searchFull, type SearchResult } from "../lib/bridge";
import type { Hit, Kind } from "../lib/types";
import type { Notify } from "./useToasts";
import { t } from "../lib/i18n";

/**
 * Debounced search with stale-response protection: a slow earlier query
 * (e.g. waiting on model inference) can never overwrite a newer one.
 */
export function useSearch(active: boolean, shelfId: number | null, notify: Notify, revision: unknown) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind | null>(null);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    let current = true;
    if (!active || !query.trim()) { setResult(null); setSearching(false); return; }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const found = await searchFull(query.trim(), 60, shelfId, kind);
        if (!current) return;
        setResult(found);
        setSelected(prev => found.hits.some(h => h.card_id === prev) ? prev : found.hits[0]?.card_id ?? null);
      } catch (e) {
        if (current) { setResult(null); notify(t("toast.searchFailed"), String(e), "warn"); }
      } finally {
        if (current) setSearching(false);
      }
    }, 140);
    return () => { current = false; window.clearTimeout(timer); };
  }, [query, kind, shelfId, active, notify, revision]);

  const hits: Hit[] = result?.hits ?? [];
  return { query, setQuery, kind, setKind, result, hits, searching, selected, setSelected };
}
