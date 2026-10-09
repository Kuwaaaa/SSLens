export interface InteractionCandidate { selector: string; text: string; kind: string; expanded: string | null }

export function collectInteractionCandidates(): InteractionCandidate[] {
  const selectorFor = (element: Element): string => {
    if (element.id) return `#${CSS.escape(element.id)}`;
    const parts: string[] = [];
    let current: Element | null = element;
    while (current && current !== document.documentElement && parts.length < 5) {
      let part = current.tagName.toLowerCase();
      part += [...current.classList].slice(0, 2).map((name) => `.${CSS.escape(name)}`).join("");
      parts.unshift(part);
      current = current.parentElement;
    }
    return parts.join(" > ");
  };
  const forbidden = /delete|remove|buy|purchase|checkout|pay|submit|sign ?out|log ?out|unsubscribe|subscribe|confirm/i;
  const query = ["[aria-expanded]", "details > summary", "[role=tab]", "button[aria-haspopup]", "button[aria-controls]", "a[aria-haspopup]", "a[aria-controls]", ".swiper-button-next", ".swiper-button-prev", "[class*=carousel] button", "[class*=accordion] button"].join(",");
  const seen = new Set<string>();
  const candidates = [...document.querySelectorAll(query)].flatMap((element) => {
    if (!(element instanceof HTMLElement)) return [];
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (rect.width <= 0 || rect.height <= 0 || style.display === "none" || style.visibility === "hidden") return [];
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return [];
    if (element.closest("form") || (element instanceof HTMLButtonElement && element.type === "submit")) return [];
    const text = (element.getAttribute("aria-label") ?? element.innerText ?? element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (forbidden.test(text)) return [];
    const anchor = element.closest("a[href]") as HTMLAnchorElement | null;
    if (anchor) {
      try { if (new URL(anchor.href, location.href).origin !== location.origin) return []; } catch { return []; }
    }
    const selector = selectorFor(element);
    if (seen.has(selector)) return [];
    seen.add(selector);
    return [{ selector, text, kind: element.getAttribute("role") ?? element.tagName.toLowerCase(), expanded: element.getAttribute("aria-expanded") }];
  });
  const hoverCandidates = [...document.querySelectorAll("nav a, nav [role=link], header a")].flatMap((element) => {
    if (!(element instanceof HTMLElement)) return [];
    const target = element.nextElementSibling ?? element.parentElement?.querySelector(":scope > ul, :scope > [role=menu], :scope > [class*=menu]");
    if (!target) return [];
    const selector = selectorFor(element);
    if (seen.has(selector)) return [];
    seen.add(selector);
    return [{ selector, text: (element.innerText || element.textContent || "").trim().slice(0, 120), kind: "hover", expanded: element.getAttribute("aria-expanded") }];
  });
  return [...candidates, ...hoverCandidates].slice(0, 20);
}

export function collectVisibleDomState(): Array<{ selector: string; text: string }> {
  const selectorFor = (element: Element): string => {
    if (element.id) return `#${CSS.escape(element.id)}`;
    const parts: string[] = [];
    let current: Element | null = element;
    while (current && current !== document.documentElement && parts.length < 5) {
      let part = current.tagName.toLowerCase();
      part += [...current.classList].slice(0, 2).map((name) => `.${CSS.escape(name)}`).join("");
      parts.unshift(part);
      current = current.parentElement;
    }
    return parts.join(" > ");
  };
  return [...document.querySelectorAll("body *")].flatMap((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= innerHeight || style.display === "none" || style.visibility === "hidden") return [];
    const text = (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!text || element.children.length > 3) return [];
    return [{ selector: selectorFor(element), text }];
  }).slice(0, 500);
}
