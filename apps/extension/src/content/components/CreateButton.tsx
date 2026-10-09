import type { SelectionDraft } from "../types";

export function CreateButton({ draft, onClick }: { draft: SelectionDraft; onClick: () => void }) {
  const buttonHeight = 28;
  const markerBand = 24;
  const below = draft.rect.bottom + markerBand + 6;
  const above = draft.rect.top - markerBand - buttonHeight - 6;
  const top = below + buttonHeight <= window.innerHeight - 8
    ? below
    : Math.max(8, above);
  const left = Math.max(8, Math.min(window.innerWidth - 130, draft.rect.left));
  return (
    <button
      className="create-button"
      style={{ top, left, minHeight: buttonHeight }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <svg className="create-button-icon" viewBox="0 0 14 10" aria-hidden="true"><path d="M4 1H1v8h3M10 1h3v8h-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      <span>Create Lens</span>
    </button>
  );
}
