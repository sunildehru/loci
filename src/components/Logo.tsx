/**
 * The mark: an alcove of the memory palace. Classical memory placed what
 * it kept in the niches of an imagined building; this niche is lit and
 * keystoned, holds two volumes, and one more leans against the arch, the
 * memory that refuses the grid.
 */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      {/* The lit niche, then its arch on two jambs. */}
      <path d="M5.5 28.5V14.5a10.5 10.5 0 0 1 21 0v14z" fill="currentColor" opacity="0.13" />
      <path d="M5.5 28.5V14.5a10.5 10.5 0 0 1 21 0v14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      {/* The keystone, set into the arch. */}
      <path d="M14.2 2.4h3.6l-.75 3.9h-2.1z" fill="currentColor" />
      {/* Three volumes, the middle tallest, gilt-banded. */}
      <rect x="8.2" y="14.6" width="4" height="13.9" rx="0.8" fill="currentColor" />
      <rect x="13" y="11.2" width="4" height="17.3" rx="0.8" fill="currentColor" opacity="0.82" />
      <path d="M8.2 17.4h4M8.2 25.6h4M13 14.2h4M13 25.6h4" stroke="var(--logo-gilt, #f4dcaa)" strokeWidth="0.75" opacity="0.85" />
      {/* The one that leans against the arch: the memory that refuses the grid. */}
      <path d="M17.95 28.5 22.35 12.4l3.1.9-4.3 15.2z" fill="currentColor" opacity="0.6" />
      <path d="M2.6 28.6h26.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <div className="wordmark">
      <span className="wordmark-name">Mnemoteca</span>
      <span className="wordmark-sub">A library for your memory</span>
    </div>
  );
}
