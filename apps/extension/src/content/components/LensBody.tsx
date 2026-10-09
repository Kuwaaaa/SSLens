import { useState } from "react";

import { RenderBody } from "../../refs";
import type { ReferenceContext } from "../../reference-token";

const LONG_LENS_PREVIEW_CHARS = 520;

interface LensBodyProps extends ReferenceContext {
  body: string;
}

export function LensBody({ body, ...references }: LensBodyProps) {
  const [expanded, setExpanded] = useState(false);
  const isLong = body.length > LONG_LENS_PREVIEW_CHARS || body.split(/\r?\n/).length > 10;

  return (
    <>
      <div className={"body" + (isLong ? " long" : "") + (expanded ? " expanded" : "")}>
        <div className="body-scroll">
          <RenderBody body={body} {...references} />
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
