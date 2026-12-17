import type { CSSProperties } from "react";
import { clothFor } from "../lib/binding";

/** A shelf's spine: its cloth, gilt bands, and a height that grows with its share of the library. */
export function Spine({ shelfId, share, tall = 20 }: { shelfId: number; share: number; tall?: number }) {
  const short = Math.round(tall * 0.65);
  const height = short + Math.round(Math.min(1, Math.sqrt(Math.max(0, share))) * (tall - short));
  return <span className="spine" aria-hidden="true" style={{ "--cloth": clothFor(shelfId), "--h": `${height}px` } as CSSProperties} />;
}
