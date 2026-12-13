// A gentle rubber band for the page area only. Chromium's own elastic
// overscroll moves the whole window (title bar and sidebar too), so the
// window itself does not bounce; instead, when a page is scrolled past its
// top or bottom, just that page's content stretches a little and springs
// back, as a native list does.

const MAX = 90; // px the content can stretch

/** The next stretch, given the current one and a wheel delta: resistance grows toward MAX. */
export function stretch(current: number, delta: number, max = MAX): number {
  const next = current - delta * 0.35 * (1 - Math.min(1, Math.abs(current) / max));
  return Math.max(-max, Math.min(max, next));
}

export function installRubberBand(root: Document = document) {
  if (typeof window === "undefined") return () => {};
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let target: HTMLElement | null = null;
  let offset = 0;
  let timer = 0;

  const release = () => {
    if (!target) return;
    target.style.transition = "transform .45s cubic-bezier(.22,1,.36,1)";
    target.style.transform = "";
    offset = 0;
    target = null;
  };

  const onWheel = (e: WheelEvent) => {
    if (reduce?.matches || e.ctrlKey) return;
    const scroller = (e.target as HTMLElement | null)?.closest?.(".view-wrap") as HTMLElement | null;
    const content = scroller?.firstElementChild as HTMLElement | null;
    if (!scroller || !content) return;
    const atTop = scroller.scrollTop <= 0;
    const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
    const pulling = (atTop && e.deltaY < 0) || (atBottom && e.deltaY > 0) || offset !== 0;
    if (!pulling) return;
    if (target && target !== content) release();
    target = content;
    offset = stretch(offset, e.deltaY);
    // Scrolling back toward the content undoes the stretch before scrolling resumes.
    if ((offset > 0 && !atTop) || (offset < 0 && !atBottom)) offset = 0;
    content.style.transition = "none";
    content.style.transform = offset ? `translateY(${offset.toFixed(1)}px)` : "";
    window.clearTimeout(timer);
    timer = window.setTimeout(release, 140);
  };

  root.addEventListener("wheel", onWheel, { passive: true });
  return () => root.removeEventListener("wheel", onWheel);
}
