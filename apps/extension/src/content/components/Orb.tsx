interface OrbProps {
  occupied: boolean | null;
  expanded: boolean;
  onToggle: () => void;
}

export function Orb({ occupied, expanded, onToggle }: OrbProps) {
  const status = occupied === null ? "Connecting" : occupied ? "Someone is here" : "No one here yet";

  return (
    <button
      className={`orb ${occupied === null ? "connecting" : occupied ? "occupied" : ""}`}
      onClick={onToggle}
      aria-label={`lumen: ${status}. Open page panel`}
      aria-expanded={expanded}
      title={status}
    >
      <svg className="orb-mark" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect className="orb-card-back" x="4.5" y="4.5" width="13" height="16" rx="2" />
        <rect className="orb-card-front" x="10.5" y="8.5" width="13" height="16" rx="2" />
        <path className="orb-card-lines" d="M14 13h6M14 17h4" />
      </svg>
      <span className="orb-presence" aria-hidden="true" />
    </button>
  );
}
