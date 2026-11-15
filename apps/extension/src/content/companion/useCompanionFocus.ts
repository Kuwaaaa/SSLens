import { useLayoutEffect, useRef, type RefObject } from "react";

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]';

/** Dismiss a transient panel, and contain keyboard focus for modal sheets. */
export function useCompanionFocus(open: boolean, ref: RefObject<HTMLElement | null>, onClose: () => void, trap = false, dismissOutside = true, restoreFocus = true) {
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const options = useRef({ trap, dismissOutside, restoreFocus });
  options.current = { trap, dismissOutside, restoreFocus };
  useLayoutEffect(() => {
    const scope = ref.current;
    if (!open || !scope) return;
    const root = scope.getRootNode() as Document | ShadowRoot;
    const previous = root.activeElement;
    let pageInteraction = false;
    const items = () => [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(node => node.getClientRects().length > 0 && node.tabIndex >= 0);
    (scope.querySelector<HTMLElement>("[data-companion-initial-focus]") ?? items()[0] ?? scope).focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeRef.current(); }
      if (!options.current.trap || event.key !== "Tab") return;
      const targets = items();
      const current = root.activeElement;
      const index = targets.indexOf(current as HTMLElement);
      if (!targets.length) { event.preventDefault(); scope.focus(); return; }
      if (event.shiftKey ? index <= 0 : index < 0 || index === targets.length - 1) {
        event.preventDefault(); targets[event.shiftKey ? targets.length - 1 : 0].focus();
      }
    };
    const outside = (event: PointerEvent) => {
      if (!event.composedPath().includes(scope) && !options.current.dismissOutside) pageInteraction = true;
      if (!options.current.dismissOutside) return;
      if (!event.composedPath().some(node => node === scope || (node instanceof Element && scope.id && node.getAttribute("aria-controls") === scope.id))) closeRef.current();
    };
    const contain = (event: FocusEvent) => {
      if (options.current.trap && !event.composedPath().includes(scope)) (items()[0] ?? scope).focus();
    };
    window.addEventListener("keydown", keydown, true);
    window.addEventListener("pointerdown", outside);
    window.addEventListener("focusin", contain);
    return () => {
      window.removeEventListener("keydown", keydown, true);
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("focusin", contain);
      if (!pageInteraction && options.current.restoreFocus && previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open, ref]);
}
