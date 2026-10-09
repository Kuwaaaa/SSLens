export type LensView = {
  kind: "lens";
  id: string;
  lensId: string;
  label: string;
  scrollTop: number;
};

export type ThreadView = {
  kind: "thread";
  id: "thread";
  label: string;
  scrollTop: number;
};

export type LensCardView = ThreadView | LensView;
export type LensCardViewKind = LensCardView["kind"];
export type LensViewStack = { views: LensCardView[] };

export type ViewStackAction =
  | { type: "push-lens"; lensId: string; label: string }
  | { type: "pop" }
  | { type: "pop-to"; index: number }
  | { type: "scroll"; index: number; scrollTop: number }
  | { type: "close" };

export function createViewStack(label: string): LensViewStack {
  return { views: [{ kind: "thread", id: "thread", label, scrollTop: 0 }] };
}

export function reduceViewStack(stack: LensViewStack, action: ViewStackAction): LensViewStack {
  switch (action.type) {
    case "push-lens": {
      const existingIndex = stack.views.findIndex((view) => view.kind === "lens" && view.lensId === action.lensId);
      if (existingIndex >= 0) return {
        views: stack.views.slice(0, existingIndex + 1).map((view, index) => index === existingIndex ? { ...view, label: action.label } : view),
      };
      return {
        views: [...stack.views, { kind: "lens", id: `lens:${action.lensId}`, lensId: action.lensId, label: action.label, scrollTop: 0 }],
      };
    }
    case "pop":
      return stack.views.length > 1 ? { views: stack.views.slice(0, -1) } : stack;
    case "pop-to":
      return action.index >= 0 && action.index < stack.views.length ? { views: stack.views.slice(0, action.index + 1) } : stack;
    case "scroll":
      return action.index >= 0 && action.index < stack.views.length
        ? { views: stack.views.map((view, index) => index === action.index ? { ...view, scrollTop: action.scrollTop } : view) }
        : stack;
    case "close":
      return { views: [] };
  }
}

export function stackCrumbs(stack: LensViewStack, maxVisible = 3): Array<{ index: number; label: string; collapsed: boolean }> {
  const last = stack.views.length - 1;
  if (stack.views.length <= maxVisible) return stack.views.map((view, index) => ({ index, label: view.label, collapsed: false }));
  return [
    { index: 0, label: stack.views[0].label, collapsed: false },
    { index: -1, label: "\u2026", collapsed: true },
    { index: last, label: stack.views[last].label, collapsed: false },
  ];
}

export function hiddenCrumbs(stack: LensViewStack, maxVisible = 3): Array<{ index: number; label: string }> {
  if (stack.views.length <= maxVisible) return [];
  return stack.views.slice(1, -1).map((view, offset) => ({ index: offset + 1, label: view.label }));
}

export function truncateCrumbLabel(label: string, maxLength: number): string {
  const normalized = label.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxLength) return normalized;
  const candidate = normalized.slice(0, Math.max(1, maxLength - 1)).trimEnd();
  const boundary = candidate.lastIndexOf(" ");
  const text = boundary >= Math.floor(maxLength * 0.55) ? candidate.slice(0, boundary) : candidate;
  return text.trimEnd() + "…";
}
