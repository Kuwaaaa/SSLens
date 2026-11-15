import { useLocale } from "../../shared/i18n";
import type { SelectionDraft } from "../types";

export function CreateButton({ draft, onClick }: { draft: SelectionDraft; onClick: () => void }) {
  const { t } = useLocale();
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
      type="button"
      className="create-button"
      style={{ top, left, minHeight: buttonHeight }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <span>{t("lens.add")}</span>
    </button>
  );
}
