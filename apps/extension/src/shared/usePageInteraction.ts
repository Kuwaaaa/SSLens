import { useCallback, useSyncExternalStore } from "react";
import { matchesInteraction, matchesModifiers, normalizeInteractionBindings, type InteractionBinding, type ModifierState } from "./interaction-bindings";
import { getInteractionBindings, KEY_INTERACTION_BINDINGS } from "./storage";

// One storage subscription and modifier tracker per document, shared by all surfaces.
const idle: ModifierState = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
let modifiers = idle;
let bindings = { pageInteraction: null as InteractionBinding | null, regionSelection: null as InteractionBinding | null };
let snapshot: { binding: InteractionBinding | null; regionBinding: InteractionBinding | null; pointerEnabled: boolean; regionPointerEnabled: boolean } = { binding: null, regionBinding: null, pointerEnabled: false, regionPointerEnabled: false };
const listeners = new Set<() => void>();
function update(nextBindings = bindings) {
  bindings = nextBindings;
  const binding = bindings.pageInteraction;
  const regionBinding = bindings.regionSelection;
  const pointerEnabled = !!binding && matchesModifiers(binding, modifiers);
  const regionPointerEnabled = !!regionBinding && matchesModifiers(regionBinding, modifiers);
  if (binding === snapshot.binding && regionBinding === snapshot.regionBinding && pointerEnabled === snapshot.pointerEnabled && regionPointerEnabled === snapshot.regionPointerEnabled) return;
  snapshot = { binding, regionBinding, pointerEnabled, regionPointerEnabled };
  listeners.forEach(listener => listener());
}
function track(event: ModifierState) {
  modifiers = { ctrlKey: event.ctrlKey, altKey: event.altKey, shiftKey: event.shiftKey, metaKey: event.metaKey };
  update();
}
function reset() { modifiers = idle; update(); }
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    let current = true;
    let revision = 0;
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local" || !changes[KEY_INTERACTION_BINDINGS]) return;
      revision++;
      const next = normalizeInteractionBindings(changes[KEY_INTERACTION_BINDINGS].newValue);
      update({ pageInteraction: next.pageInteraction, regionSelection: next.regionSelection });
    };
    chrome.storage.onChanged?.addListener(changed);
    void getInteractionBindings().then(value => {
      if (current && revision === 0) update({ pageInteraction: value.pageInteraction, regionSelection: value.regionSelection });
    }).catch(() => { /* Keep entries transparent until preferences can be read. */ });
    window.addEventListener("keydown", track, true);
    window.addEventListener("keyup", track, true);
    window.addEventListener("pointermove", track, true);
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", reset);
    cleanup = () => {
      current = false;
      chrome.storage.onChanged?.removeListener(changed);
      window.removeEventListener("keydown", track, true);
      window.removeEventListener("keyup", track, true);
      window.removeEventListener("pointermove", track, true);
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", reset);
      modifiers = idle;
      bindings = { pageInteraction: null, regionSelection: null };
      snapshot = { binding: null, regionBinding: null, pointerEnabled: false, regionPointerEnabled: false };
    };
  }
  return () => { listeners.delete(listener); if (!listeners.size) cleanup(); };
}
let cleanup = () => {};
const getSnapshot = () => snapshot;

export function usePageInteraction(kind: keyof typeof bindings = "pageInteraction") {
  const current = useSyncExternalStore(subscribe, getSnapshot);
  const binding = kind === "regionSelection" ? current.regionBinding : current.binding;
  const pointerEnabled = kind === "regionSelection" ? current.regionPointerEnabled : current.pointerEnabled;
  // Only real buttons opt into keyboard-generated clicks (Enter/Space, detail 0).
  const accepts = useCallback((event: ModifierState & { button: number; detail: number }, button = false) =>
    (button && event.detail === 0) || (!!binding && matchesInteraction(binding, event)), [binding]);
  return { pointerEnabled, isActive: pointerEnabled, accepts };
}
