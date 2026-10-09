import type { StyleSample } from "../lib/tokens";

export interface RuntimeAnimation {
  identity: string;
  selector: string;
  type: string;
  properties: string[];
  keyframes: Keyframe[];
  duration: number | string;
  delay: number | string;
  easing: string;
  iterations: number;
  fill: FillMode;
}

export interface CssKeyframes {
  name: string;
  cssText: string;
}

export interface TransitionDeclaration {
  selector: string;
  property: string;
  duration: string;
  easing: string;
  delay: string;
}

export interface ScrollStepSnapshot {
  scrollY: number;
  elementsInView: Array<{
    selector: string;
    rect: { x: number; y: number; width: number; height: number };
    role: string;
    tag: string;
    text: string;
  }>;
  animations: RuntimeAnimation[];
}

export function collectStyleSamples(): StyleSample[] {
  const visible = (element: Element): boolean => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
  };

  return [...document.querySelectorAll("*")].filter((element) => visible(element) && !element.closest('[id*="onetrust" i], [class*="onetrust" i], [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="osano" i], [class*="osano" i], [id^="cc-" i], [class^="cc-" i]')).slice(0, 10_000).map((element) => {
    const style = getComputedStyle(element);
    return {
      color: style.color,
      backgroundColor: style.backgroundColor,
      borderColors: [style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor],
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      lineHeight: style.lineHeight,
      letterSpacing: style.letterSpacing,
      borderRadius: style.borderRadius,
      boxShadow: style.boxShadow,
      backdropFilter: style.backdropFilter,
      filter: style.filter,
      backgroundImage: style.backgroundImage,
    };
  });
}

export function collectAnimations(): {
  runtime: RuntimeAnimation[];
  keyframes: CssKeyframes[];
  transitions: TransitionDeclaration[];
} {
  const selectorFor = (element: Element | null): string => {
    if (!element) return "unknown";
    if (element.id) return `#${CSS.escape(element.id)}`;
    const parts: string[] = [];
    let current: Element | null = element;
    while (current && current !== document.documentElement && parts.length < 4) {
      let part = current.tagName.toLowerCase();
      part += [...current.classList].slice(0, 2).map((name) => `.${CSS.escape(name)}`).join("");
      const parent: Element | null = current.parentElement;
      if (parent) {
        const peers = [...parent.children].filter((child) => child.tagName === current?.tagName);
        if (peers.length > 1) part += `:nth-of-type(${peers.indexOf(current) + 1})`;
      }
      parts.unshift(part);
      current = parent;
    }
    return parts.join(" > ");
  };
  const consent = (element: Element | null): boolean => Boolean(element?.closest(
    '[id*="onetrust" i], [class*="onetrust" i], [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="osano" i], [class*="osano" i], [id^="cc-" i], [class^="cc-" i], [class*=" cookiebot" i]',
  ));
  const runtime = document.getAnimations().flatMap((animation) => {
    const effect = animation.effect as KeyframeEffect | null;
    const target = effect?.target instanceof Element ? effect.target : null;
    if (consent(target)) return [];
    const keyed = animation as Animation & { __adIdentity?: string };
    const global = globalThis as typeof globalThis & { __adAnimationCounter?: number };
    global.__adAnimationCounter = global.__adAnimationCounter ?? 0;
    keyed.__adIdentity = keyed.__adIdentity ?? `animation-${++global.__adAnimationCounter}`;
    const timing = effect?.getTiming();
    const keyframes = effect?.getKeyframes() ?? [];
    const properties = [...new Set(keyframes.flatMap((frame) => Object.keys(frame).filter((key) =>
      !["offset", "computedOffset", "easing", "composite"].includes(key),
    )))].sort();
    let type = "WAAPI";
    if (typeof CSSAnimation !== "undefined" && animation instanceof CSSAnimation) type = "CSSAnimation";
    else if (typeof CSSTransition !== "undefined" && animation instanceof CSSTransition) type = "CSSTransition";
    return [{
      identity: keyed.__adIdentity,
      selector: selectorFor(target),
      type,
      properties,
      keyframes,
      duration: typeof timing?.duration === "object" ? String(timing.duration) : (timing?.duration ?? 0),
      delay: timing?.delay ?? 0,
      easing: timing?.easing ?? "linear",
      iterations: timing?.iterations ?? 1,
      fill: timing?.fill ?? "auto",
    }];
  });

  const keyframes: CssKeyframes[] = [];
  const visitRules = (rules: CSSRuleList): void => {
    for (const rule of [...rules]) {
      if (rule instanceof CSSKeyframesRule) keyframes.push({ name: rule.name, cssText: rule.cssText });
      else if ("cssRules" in rule) visitRules((rule as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of [...document.styleSheets]) {
    try { visitRules(sheet.cssRules); } catch { /* Cross-origin stylesheet. */ }
  }

  const transitions: TransitionDeclaration[] = [];
  for (const element of [...document.querySelectorAll("*")].slice(0, 10_000)) {
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || consent(element)) continue;
    const style = getComputedStyle(element);
    if ((style.transitionProperty === "all" || style.transitionProperty.split(",").some((item) => item.trim() !== "none"))
      && style.transitionDuration.split(",").some((item) => item.trim() !== "0s")) {
      transitions.push({
        selector: selectorFor(element),
        property: style.transitionProperty,
        duration: style.transitionDuration,
        easing: style.transitionTimingFunction,
        delay: style.transitionDelay,
      });
    }
  }
  return { runtime, keyframes, transitions };
}

export function collectScrollSnapshot(): ScrollStepSnapshot {
  const selectorFor = (element: Element | null): string => {
    if (!element) return "unknown";
    if (element.id) return `#${CSS.escape(element.id)}`;
    const parts: string[] = [];
    let current: Element | null = element;
    while (current && current !== document.documentElement && parts.length < 4) {
      let part = current.tagName.toLowerCase();
      part += [...current.classList].slice(0, 2).map((name) => `.${CSS.escape(name)}`).join("");
      const parent: Element | null = current.parentElement;
      if (parent) {
        const peers = [...parent.children].filter((child) => child.tagName === current?.tagName);
        if (peers.length > 1) part += `:nth-of-type(${peers.indexOf(current) + 1})`;
      }
      parts.unshift(part);
      current = parent;
    }
    return parts.join(" > ");
  };
  const consent = (element: Element | null): boolean => Boolean(element?.closest(
    '[id*="onetrust" i], [class*="onetrust" i], [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="osano" i], [class*="osano" i], [id^="cc-" i], [class^="cc-" i], [class*=" cookiebot" i]',
  ));
  const animations = document.getAnimations().flatMap((animation) => {
    const effect = animation.effect as KeyframeEffect | null;
    const target = effect?.target instanceof Element ? effect.target : null;
    if (consent(target)) return [];
    const keyed = animation as Animation & { __adIdentity?: string };
    const global = globalThis as typeof globalThis & { __adAnimationCounter?: number };
    global.__adAnimationCounter = global.__adAnimationCounter ?? 0;
    keyed.__adIdentity = keyed.__adIdentity ?? `animation-${++global.__adAnimationCounter}`;
    const timing = effect?.getTiming();
    const keyframes = effect?.getKeyframes() ?? [];
    const properties = [...new Set(keyframes.flatMap((frame) => Object.keys(frame).filter((key) =>
      !["offset", "computedOffset", "easing", "composite"].includes(key),
    )))].sort();
    let type = "WAAPI";
    if (typeof CSSAnimation !== "undefined" && animation instanceof CSSAnimation) type = "CSSAnimation";
    else if (typeof CSSTransition !== "undefined" && animation instanceof CSSTransition) type = "CSSTransition";
    return [{
      identity: keyed.__adIdentity,
      selector: selectorFor(target),
      type,
      properties,
      keyframes,
      duration: typeof timing?.duration === "object" ? String(timing.duration) : (timing?.duration ?? 0),
      delay: timing?.delay ?? 0,
      easing: timing?.easing ?? "linear",
      iterations: timing?.iterations ?? 1,
      fill: timing?.fill ?? "auto",
    }];
  });
  const elementsInView = [...document.querySelectorAll("body *")].flatMap((element) => {
    if (consent(element)) return [];
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= innerHeight
      || rect.right <= 0 || rect.left >= innerWidth || style.visibility === "hidden" || style.display === "none") return [];
    const text = (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    return [{
      selector: selectorFor(element),
      rect: {
        x: Number(rect.x.toFixed(2)),
        y: Number(rect.y.toFixed(2)),
        width: Number(rect.width.toFixed(2)),
        height: Number(rect.height.toFixed(2)),
      },
      role: element.getAttribute("role") ?? "",
      tag: element.tagName.toLowerCase(),
      text,
    }];
  }).slice(0, 500);
  return { scrollY, elementsInView, animations };
}

export function collectPageFacts(): {
  flags: Record<string, boolean>;
  shaders: Array<{ type: string; source: string }>;
  motionLibraries: { gsap: unknown[]; scrollTrigger: unknown[] };
  challenge: { title: string; bodyText: string; iframeUrls: string[] };
  links: string[];
  mediaUrls: string[];
} {
  const global = globalThis as typeof globalThis & {
    gsap?: {
      globalTimeline?: { getChildren?: (nested?: boolean, tweens?: boolean, timelines?: boolean) => unknown[] };
      plugins?: { ScrollTrigger?: unknown };
    };
    ScrollTrigger?: { getAll?: () => unknown[] };
    Lenis?: unknown;
    LocomotiveScroll?: unknown;
    lottie?: unknown;
    rive?: unknown;
    THREE?: unknown;
    __adShaders?: Array<{ type: string; source: string }>;
  };
  const selectorFor = (element: Element | null): string => {
    if (!element) return "unknown";
    if (element.id) return `#${CSS.escape(element.id)}`;
    const parts: string[] = [];
    let current: Element | null = element;
    while (current && current !== document.documentElement && parts.length < 4) {
      let part = current.tagName.toLowerCase();
      part += [...current.classList].slice(0, 2).map((name) => `.${CSS.escape(name)}`).join("");
      parts.unshift(part);
      current = current.parentElement;
    }
    return parts.join(" > ");
  };
  const gsap: unknown[] = [];
  try {
    const children = global.gsap?.globalTimeline?.getChildren?.(true, true, true) ?? [];
    for (const child of children) {
      const tween = child as { targets?: () => unknown[]; vars?: Record<string, unknown>; duration?: () => number };
      gsap.push({
        targets: tween.targets?.().map((target) => target instanceof Element ? selectorFor(target) : String(target)),
        vars: tween.vars,
        duration: tween.duration?.(),
        ease: tween.vars?.ease,
      });
    }
  } catch { /* GSAP internals differ by version. */ }

  const scrollTrigger: unknown[] = [];
  const scrollTriggerApi = global.ScrollTrigger
    ?? global.gsap?.plugins?.ScrollTrigger as typeof global.ScrollTrigger | undefined;
  try {
    for (const raw of scrollTriggerApi?.getAll?.() ?? []) {
      const trigger = raw as {
        trigger?: Element;
        start?: unknown;
        end?: unknown;
        pin?: unknown;
        vars?: { scrub?: unknown; trigger?: Element };
      };
      scrollTrigger.push({
        trigger: selectorFor(trigger.trigger ?? trigger.vars?.trigger ?? null),
        start: trigger.start ?? null,
        end: trigger.end ?? null,
        pin: Boolean(trigger.pin),
        scrub: trigger.vars?.scrub ?? false,
      });
    }
  } catch { /* ScrollTrigger internals differ by version. */ }

  return {
    flags: {
      gsap: Boolean(global.gsap),
      scrollTrigger: Boolean(scrollTriggerApi),
      pinSpacer: Boolean(document.querySelector(".pin-spacer")),
      lenis: Boolean(global.Lenis || document.documentElement.classList.contains("lenis")),
      locomotive: Boolean(global.LocomotiveScroll || document.querySelector("[data-scroll-container]")),
      lottie: Boolean(global.lottie || document.querySelector("lottie-player, dotlottie-player")),
      rive: Boolean(global.rive || document.querySelector("canvas[data-rive]")),
      webgl: Boolean(document.querySelector("canvas")) || Boolean(global.__adShaders?.length),
      three: Boolean(global.THREE),
    },
    shaders: global.__adShaders ?? [],
    motionLibraries: { gsap, scrollTrigger },
    challenge: {
      title: document.title,
      bodyText: document.body?.innerText ?? "",
      iframeUrls: [...document.querySelectorAll("iframe")].map((frame) => frame.src),
    },
    links: [...document.querySelectorAll("a[href]")].map((anchor) => (anchor as HTMLAnchorElement).href),
    mediaUrls: [...document.querySelectorAll("video, video source")].flatMap((element) => {
      if (element instanceof HTMLVideoElement) return [element.currentSrc, element.src].filter(Boolean);
      return element instanceof HTMLSourceElement ? [element.src].filter(Boolean) : [];
    }),
  };
}
