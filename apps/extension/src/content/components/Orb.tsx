import { usePageInteraction } from "../../shared/usePageInteraction";
interface OrbProps {
  occupied: boolean | null;
  expanded: boolean;
  onToggle: () => void;
}

export function Orb({ occupied, expanded, onToggle }: OrbProps) {
  const interaction = usePageInteraction();
  const status = occupied === null ? "connecting" : occupied ? "someone here" : "quiet";
  const descriptionId = useId();
  const maskId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [scrolling, setScrolling] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    let timer = 0;
    const scroll = () => {
      setScrolling(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setScrolling(false), 600);
    };
    document.addEventListener("scroll", scroll, { passive: true, capture: true });
    return () => { document.removeEventListener("scroll", scroll, true); window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    const host = (buttonRef.current?.getRootNode() as ShadowRoot)?.host;
    const check = () => {
      // Composite body over html over the browser's light canvas.
      let rgb = [255, 255, 255];
      for (const node of [document.documentElement, document.body]) {
        if (!node) continue;
        const channels = getComputedStyle(node).backgroundColor.match(/[\d.]+/g)?.map(Number);
        if (!channels || channels.length < 3) continue;
        const alpha = channels[3] ?? 1;
        rgb = rgb.map((channel, index) => channels[index] * alpha + channel * (1 - alpha));
      }
      setDark(rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722 < 128);
    };
    check();
    const observer = new MutationObserver(check);
    for (const node of [document.documentElement, document.body, host]) {
      if (node) observer.observe(node, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-lumen-theme", "data-color-mode"] });
    }
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", check);
    window.addEventListener("pageshow", check);
    return () => { observer.disconnect(); media.removeEventListener("change", check); window.removeEventListener("pageshow", check); };
  }, []);

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`orb ${occupied === null ? "connecting" : occupied ? "occupied" : ""} ${scrolling ? "scrolling" : ""} ${dark ? "host-dark" : ""}`}
      style={{ pointerEvents: interaction.pointerEnabled ? "auto" : "none" }}
      onClick={event => { if (!interaction.accepts(event, true)) return; event.preventDefault(); event.stopPropagation(); onToggle(); }}
      aria-label="Open companion"
      aria-expanded={expanded}
      aria-describedby={descriptionId}
    >
      <svg className="orb-mark" viewBox="0 0 120 12" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={maskId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="black" />
            <stop offset="0.2" stopColor="white" />
            <stop offset="0.8" stopColor="white" />
            <stop offset="1" stopColor="black" />
          </linearGradient>
          <mask id={`${maskId}-taper`} maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="12">
            <rect width="120" height="12" fill={`url(#${maskId})`} />
          </mask>
        </defs>
        <g className="orb-wave" mask={`url(#${maskId}-taper)`}>
          <path className="orb-wave-base" pathLength="120" d="M0 6 C9 5.82 15 5.43 23 5.55 S37 6.54 46 6.36 S61 5.46 70 5.62 S86 6.51 95 6.3 S109 5.55 120 5.82" />
          <path className="orb-wave-centre" d="M38 6.45 C46 6.38 52 5.58 60 5.54 S74 6.3 82 6.42" />
        </g>
      </svg>
      <span className="orb-tooltip" aria-hidden="true">companion</span>
      <span id={descriptionId} className="companion-sr-only">{status}</span>
    </button>
  );
}
import { useEffect, useId, useRef, useState } from "react";
