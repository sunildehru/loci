import { useCallback, useRef, useState } from "react";
import type { ToastData } from "../components/Feedback";

export type Notify = (title: string, body?: string, tone?: "ok" | "warn") => void;

/** One toast at a time; a newer message replaces the current one. */
export function useToasts() {
  const [toast, setToast] = useState<ToastData | null>(null);
  const id = useRef(0);
  const notify: Notify = useCallback((title, body, tone) => {
    id.current += 1;
    setToast({ id: id.current, title, body, tone });
  }, []);
  return { toast, notify, dismiss: () => setToast(null) };
}
