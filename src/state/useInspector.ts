import { useCallback, useRef, useState } from "react";
import { getCard } from "../lib/bridge";
import type { Card, CardDetail, Hit } from "../lib/types";
import type { Notify } from "./useToasts";
import { t } from "../lib/i18n";

/** The card open in the side inspector. Late responses never overwrite a newer one. */
export function useInspector(notify: Notify) {
  const [openCard, setOpenCard] = useState<Card | null>(null);
  const [detail, setDetail] = useState<CardDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const request = useRef(0);

  const close = useCallback(() => {
    request.current++;
    setOpenCard(null);
    setDetail(null);
  }, []);

  const openById = useCallback(async (id: number, fallback?: Partial<Card>) => {
    const mine = ++request.current;
    setOpenCard({
      id,
      shelf_id: fallback?.shelf_id ?? 0,
      title: fallback?.title ?? "Loading…",
      path: fallback?.path ?? "",
      ext: fallback?.ext ?? "",
      kind: fallback?.kind ?? "file",
      meta: fallback?.meta ?? "{}",
      size: fallback?.size ?? 0,
      modified: fallback?.modified ?? 0,
      excerpt: fallback?.excerpt ?? "",
    });
    setDetail(null);
    setLoading(true);
    try {
      const d = await getCard(id);
      if (mine !== request.current) return;
      if (d) { setDetail(d); setOpenCard(d.card); }
      else { close(); notify(t("toast.notIndexed")); }
    } catch (e) {
      if (mine === request.current) { close(); notify(t("toast.detailsFailed"), String(e), "warn"); }
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }, [close, notify]);

  const openHit = useCallback((hit: Hit) => openById(hit.card_id, {
    title: hit.title, path: hit.path, ext: hit.ext, kind: hit.kind, shelf_id: hit.shelf_id,
    excerpt: hit.snippet.replace(/[«»]/g, ""),
  }), [openById]);

  return { openCard, detail, loading, openById, openHit, close };
}
