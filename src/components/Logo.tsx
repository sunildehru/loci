/** The mark: a shelf of books, one leaning — the memory that refuses the grid. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="3.5" y="5.5" width="5" height="19" rx="1.2" fill="currentColor" />
      <rect x="10.5" y="3.5" width="4.4" height="21" rx="1.2" fill="currentColor" opacity="0.82" />
      <rect x="17" y="6.5" width="4.4" height="18" rx="1.2" fill="currentColor" opacity="0.64" />
      <path
        d="M22.2 25.4 26.6 7.9a1.2 1.2 0 0 1 1.46-.86l1.9.5a1.2 1.2 0 0 1 .86 1.46l-4.4 17.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path d="M2.5 27.5h27" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.55" />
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
