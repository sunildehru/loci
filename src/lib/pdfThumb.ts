// First-page thumbnails for PDFs on the wall, drawn with pdf.js on this
// computer. Rendered once per file and kept for the session; at most two
// render at a time so a wall of PDFs does not stall the window.
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

const cache = new Map<string, Promise<string | null>>();
let running = 0;
const queue: (() => void)[] = [];

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>(resolve => queue.push(resolve));
  running++;
  try {
    return await work();
  } finally {
    running--;
    queue.shift()?.();
  }
}

async function render(url: string, width: number): Promise<string | null> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  // No WebAssembly decoders: the app's content policy does not allow wasm, and
  // the JavaScript fallbacks cover the images in ordinary documents.
  const task = pdfjs.getDocument({ url, useWasm: false, disableAutoFetch: true, disableStream: true });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: (width * (window.devicePixelRatio || 1)) / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(Math.min(viewport.height, viewport.width * 1.5));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const out = canvas.toDataURL("image/jpeg", 0.82);
    await task.destroy();
    return out;
  } catch {
    // Encrypted, damaged or unreadable: the card falls back to its printed page.
    await task.destroy().catch(() => {});
    return null;
  }
}

/** A JPEG data URL of the first page, or null when it cannot be drawn. */
export function pdfThumb(url: string, width = 300): Promise<string | null> {
  let hit = cache.get(url);
  if (!hit) {
    hit = slot(() => render(url, width));
    cache.set(url, hit);
  }
  return hit;
}
