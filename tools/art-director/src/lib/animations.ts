export interface CollapsibleAnimation {
  selector: string;
  properties: string[];
  duration: number | string;
  easing: string;
  trigger: string;
}

export interface TransitionLike {
  selector: string;
  property: string;
}

const CONSENT_PATTERN = /(?:^|[#.\s>_-])(onetrust|cookief?bot|cookie|consent|osano|cc-)/i;

export function isConsentSelector(selector: string): boolean {
  return CONSENT_PATTERN.test(selector);
}

export function collapseAnimations<T extends CollapsibleAnimation>(animations: T[]): Array<T & { occurrences: number }> {
  const collapsed = new Map<string, T & { occurrences: number }>();
  for (const animation of animations) {
    if (isConsentSelector(animation.selector)) continue;
    const properties = [...animation.properties].sort();
    const key = JSON.stringify([animation.selector, properties, animation.duration, animation.easing]);
    const existing = collapsed.get(key);
    if (existing) {
      existing.occurrences += 1;
      if (existing.trigger === "unknown" && animation.trigger !== "unknown") existing.trigger = animation.trigger;
    } else {
      collapsed.set(key, { ...animation, properties, occurrences: 1 });
    }
  }
  return [...collapsed.values()];
}

export function expandTransitionAll<T extends TransitionLike>(
  transitions: T[],
  animations: CollapsibleAnimation[],
): T[] {
  const known = new Map<string, Set<string>>();
  for (const animation of animations) {
    if (!animation.properties.length) continue;
    const values = known.get(animation.selector) ?? new Set<string>();
    for (const property of animation.properties) values.add(property);
    known.set(animation.selector, values);
  }
  return transitions
    .filter((transition) => !isConsentSelector(transition.selector))
    .map((transition) => {
      if (transition.property.trim() !== "all") return transition;
      const properties = [...(known.get(transition.selector) ?? [])].sort();
      return properties.length ? { ...transition, property: properties.join(", ") } : transition;
    });
}
