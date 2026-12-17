import { useEffect, useState } from "react";
import { pdfSrc } from "../lib/bridge";
import { pdfThumb } from "../lib/pdfThumb";

/** A PDF's first page as a picture, for the preview and the inspector. Nothing while it draws or if it cannot. */
export function PdfFirstPage({ path, width = 520, className = "" }: { path: string; width?: number; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setSrc(null);
    pdfThumb(pdfSrc(path), width).then(s => { if (live) setSrc(s); });
    return () => { live = false; };
  }, [path, width]);
  if (!src) return null;
  return (
    <div className={`pdf-first ${className}`}>
      <img src={src} alt="" draggable={false} />
    </div>
  );
}
