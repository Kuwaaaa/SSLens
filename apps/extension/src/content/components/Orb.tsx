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
      <span className="orb-mark" aria-hidden="true">l</span>
      <span className="orb-presence" aria-hidden="true" />
    </button>
  );
}
