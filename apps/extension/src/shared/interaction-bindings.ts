/** Persisted action bindings and exact mouse matching, independent of DOM/storage. */
export const INTERACTION_MODIFIERS = ["ctrl", "alt", "shift", "meta"] as const;
export type InteractionModifier = typeof INTERACTION_MODIFIERS[number];
export interface InteractionBinding { modifiers: InteractionModifier[] }
export interface InteractionBindings { pageInteraction: InteractionBinding; regionSelection: InteractionBinding }
export const DEFAULT_INTERACTION_BINDINGS: InteractionBindings = {
  pageInteraction: { modifiers: [] },
  regionSelection: { modifiers: ["alt"] },
};

export function normalizeInteractionBindings(value: unknown): InteractionBindings {
  const source = value as Partial<InteractionBindings> | null;
  const normalize = (binding: unknown, fallback: InteractionBinding): InteractionBinding => {
    const modifiers = (binding as InteractionBinding | null)?.modifiers;
    if (!Array.isArray(modifiers) || modifiers.some(key => !INTERACTION_MODIFIERS.includes(key as InteractionModifier))) return fallback;
    return { modifiers: INTERACTION_MODIFIERS.filter(key => modifiers.includes(key)) };
  };
  return {
    pageInteraction: normalize(source?.pageInteraction, DEFAULT_INTERACTION_BINDINGS.pageInteraction),
    regionSelection: normalize(source?.regionSelection, DEFAULT_INTERACTION_BINDINGS.regionSelection),
  };
}

export interface ModifierState { ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }
export function matchesModifiers(binding: InteractionBinding, event: ModifierState): boolean {
  return INTERACTION_MODIFIERS.every(key => event[`${key}Key`] === binding.modifiers.includes(key));
}
export function matchesInteraction(binding: InteractionBinding, event: ModifierState & { button: number }): boolean {
  return event.button === 0 && matchesModifiers(binding, event);
}
