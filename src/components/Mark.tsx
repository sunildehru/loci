interface MarkProps {
  size?: number;
}

/** The shelf mark: four book spines, one leaning, on a shelf line. */
export function Mark({ size = 30 }: MarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role="img"
      aria-label="Mnemoteca"
      style={{ display: "block", flex: "none" }}
    >
      <rect width="32" height="32" rx="7" fill="var(--ink)" />
      <rect x="6" y="13" width="3" height="11" fill="#B08D57" />
      <rect x="10.6" y="9" width="3.6" height="15" fill="#B08D57" />
      <rect x="15.8" y="11.5" width="2.8" height="12.5" fill="#B08D57" />
      <rect x="19.4" y="9.6" width="3" height="12.6" fill="#B08D57" transform="rotate(13 21 22)" />
      <rect x="5" y="25" width="22" height="1.4" fill="#B08D57" />
    </svg>
  );
}
