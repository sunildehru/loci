import { useCallback, useEffect, useState } from "react";
import { addShelf as bridgeAddShelf, libraryState, recentCards, removeShelf as bridgeRemoveShelf } from "../lib/bridge";
import type { Card, LibraryState, Shelf } from "../lib/types";
import type { Notify } from "./useToasts";
import { t } from "../lib/i18n";

/** Library snapshot (shelves, stats, recent cards) and shelf membership. */
export function useLibrary(notify: Notify) {
  const [state, setState] = useState<LibraryState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [shelfFilter, setShelfFilter] = useState<number | null>(null);
  const [shelfCards, setShelfCards] = useState<{ id: number; cards: Card[] } | null>(null);

  const refresh = useCallback(async () => {
    try {
      setState(await libraryState());
      setLoadFailed(false);
    } catch (e) {
      setLoadFailed(true);
      notify(t("toast.libraryFailed"), String(e), "warn");
    }
  }, [notify]);

  useEffect(() => { void refresh(); }, [refresh]);

  // Recent cards for the selected shelf, reloaded when the library changes.
  useEffect(() => {
    if (shelfFilter === null) return;
    let live = true;
    recentCards(32, shelfFilter)
      .then(cards => { if (live) setShelfCards({ id: shelfFilter, cards }); })
      .catch(e => { if (live) notify(t("toast.shelfFailed"), String(e), "warn"); });
    return () => { live = false; };
  }, [shelfFilter, state, notify]);

  const addShelf = useCallback(async (name: string, path: string): Promise<Shelf | undefined> => {
    const shelves = await bridgeAddShelf(name, path);
    await refresh();
    return shelves.find(s => s.path === path);
  }, [refresh]);

  const removeShelf = useCallback(async (id: number): Promise<boolean> => {
    try { await bridgeRemoveShelf(id); } catch (e) { notify(t("toast.removeFailed"), String(e), "warn"); return false; }
    if (shelfFilter === id) setShelfFilter(null);
    await refresh();
    return true;
  }, [notify, refresh, shelfFilter]);

  const activeShelf = state?.shelves.find(s => s.id === shelfFilter) ?? null;
  const shelfRecent = shelfCards?.id === shelfFilter ? shelfCards.cards : null;

  return { state, loadFailed, refresh, shelfFilter, setShelfFilter, activeShelf, shelfRecent, addShelf, removeShelf };
}
