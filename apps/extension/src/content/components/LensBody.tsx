import { useState } from "react";
import type { Lens } from "@lumen/schema";

import { RenderBody } from "../../refs";

const LONG_LENS_PREVIEW_CHARS = 520;

interface LensBodyProps {
  body: string;
  knownLenses?: Lens[];
  onLensClick?: (id: string) => void;
}

export function LensBody({ body, knownLenses, onLensClick }: LensBodyProps) {
  const [expanded, setExpanded] = useState(false);
  const isLong = body.length > LONG_LENS_PREVIEW_CHARS || body.split(/\r?\n/).length > 10;

  return (
    <>
      <div className={"body" + (isLong ? " long" : "") + (expanded ? " expanded" : "")}>
        <div className="body-scroll">
          <RenderBody body={body} knownLenses={knownLenses} onLensClick={onLensClick} />
        </div>
        {isLong && !expanded && <div className="body-fade" aria-hidden="true" />}
      </div>
      {isLong && (
        <button type="button" className="body-read-more" onClick={() => setExpanded((value) => !value)}>
          {expanded ? "Show less" : "Read more"}
        </button>
      )}
    </>
  );
}
