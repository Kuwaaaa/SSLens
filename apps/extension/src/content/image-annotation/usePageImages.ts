import { useEffect, useState } from "react";
import { eligibleImage } from "./image-target";

export function usePageImages(): HTMLImageElement[] {
  const [images, setImages] = useState<HTMLImageElement[]>([]);
  useEffect(() => {
    let frame: number | null = null;
    let observed: HTMLImageElement[] = [];
    const resize = new ResizeObserver(schedule);
    function refresh() {
      frame = null;
      const next = [...document.images].filter(eligibleImage);
      if (next.length !== observed.length || next.some((image, index) => image !== observed[index])) {
        resize.disconnect();
        for (const image of next) resize.observe(image);
        observed = next;
      }
      setImages(next);
    }
    function schedule() { if (frame === null) frame = requestAnimationFrame(refresh); }
    const mutations = new MutationObserver((records) => {
      if (records.some((record) => !(record.target instanceof Element && record.target.closest("#lumen-root, [data-lumen-overlay]")))) schedule();
    });
    mutations.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcset", "sizes", "class", "style", "hidden"] });
    document.addEventListener("load", schedule, true);
    schedule();
    return () => { mutations.disconnect(); resize.disconnect(); document.removeEventListener("load", schedule, true); if (frame !== null) cancelAnimationFrame(frame); };
  }, []);
  return images;
}
