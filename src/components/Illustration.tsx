// Line drawings for empty moments, drawn in bronze ink as if by hand.
// Every stroke has pathLength 1 so CSS can draw it in; reduced motion
// shows the finished drawing.

export type IllustrationName = "shelf" | "drawer" | "box" | "pair" | "map";

const DRAWINGS: Record<IllustrationName, JSX.Element> = {
  // A shelf waiting for its books: a few volumes and a bookend.
  shelf: (
    <>
      <path pathLength={1} d="M8 62H112M16 62v7M104 62v7" />
      <rect pathLength={1} x="22" y="34" width="9" height="28" rx="1" />
      <rect pathLength={1} x="32" y="40" width="8" height="22" rx="1" />
      <path pathLength={1} className="fine" d="M22 39h9M22 57h9M32 45h8M32 57h8" />
      <path pathLength={1} d="M62 62l17-25 6.5 4.3-17 25" />
      <path pathLength={1} d="M90 62V36h6v26" />
    </>
  ),
  // A card-catalogue drawer, cards standing in it.
  drawer: (
    <>
      <path pathLength={1} className="fine" d="M32 32v-9h52v9M37 23v-6h42v6" />
      <rect pathLength={1} x="22" y="32" width="76" height="38" rx="3" />
      <rect pathLength={1} x="50" y="38" width="20" height="6" rx="1" />
      <path pathLength={1} d="M53 52h14a3 3 0 0 1 0 6H53a3 3 0 0 1 0-6Z" />
    </>
  ),
  // An open box, a ribbon bookmark dropping in.
  box: (
    <>
      <path pathLength={1} d="M30 42h60v28H30zM30 42l-10-9M90 42l10-9" />
      <path pathLength={1} className="fine" d="M30 42l10-7h40l10 7" />
      <path pathLength={1} d="M54 12v24l6-5 6 5V12z" />
    </>
  ),
  // One card and its ghost: nothing doubled up.
  pair: (
    <>
      <rect pathLength={1} x="28" y="20" width="38" height="48" rx="3" />
      <path pathLength={1} className="fine" d="M35 31h24M35 38h24M35 45h16" />
      <rect pathLength={1} className="ghost" x="56" y="14" width="38" height="48" rx="3" />
    </>
  ),
  // A folded map with a pin that has nowhere to go yet.
  map: (
    <>
      <path pathLength={1} d="M18 24l26-8 30 8 28-8v46l-28 8-30-8-26 8z" />
      <path pathLength={1} className="fine" d="M44 16v46M74 24v46" />
      <path pathLength={1} d="M60 46c-6-7-8-10-8-14a8 8 0 0 1 16 0c0 4-2 7-8 14Z" />
      <circle pathLength={1} cx="60" cy="32" r="2.6" />
    </>
  ),
};

export function Illustration({ name, size = 120 }: { name: IllustrationName; size?: number }) {
  return (
    <svg className={`illustration ill-${name}`} width={size} height={(size * 80) / 120} viewBox="0 0 120 80" aria-hidden="true">
      {DRAWINGS[name]}
    </svg>
  );
}
