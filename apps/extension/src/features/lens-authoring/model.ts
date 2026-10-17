/** Authoring data only. Selection and geometry belong to the host. */
export interface ComposerSnapshot { body: string; anonymous: boolean }
export type LensPanelMode = "closed" | "peek" | "reference";
export const emptyComposer = (): ComposerSnapshot => ({ body: "", anonymous: false });
export function composerDraftKey(scope: string, text: string): string {
  let hash = 2166136261;
  for (const character of scope + "|" + text) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return "lumen.composerDraft." + (hash >>> 0).toString(36);
}
export function composerSubmitPayload(body: string, anonymous: boolean) {
  return { type: "quick" as const, body: body.trim(), tags: [] as string[], anonymous };
}
export function friendlyComposerError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof NotSignedInError) return "Sign in from the extension popup to publish. Your draft is kept.";
  if (/401|unauthorized|token|sign.?in/i.test(message)) return "Your session expired. Sign in again, then retry.";
  if (/403|forbidden/i.test(message)) return "You do not have permission to publish this Lens.";
  if (/429|rate.?limit|too many/i.test(message)) return "Too many attempts. Wait a moment, then retry.";
  if (/timeout|timed out/i.test(message)) return "Publishing timed out. Your draft is kept. Check your connection and retry.";
  if (/network|fetch|offline|connect/i.test(message)) return "Could not reach lumen. Check your connection and retry.";
  return "Could not publish this Lens. Your draft is still here.";
}
export class NotSignedInError extends Error {
  constructor() { super("Not signed in"); this.name = "NotSignedInError"; }
}
export function reanchorError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return /403|forbidden/i.test(message) ? "Only the original author or an operator can re-anchor this Lens." : message;
}

export interface ComposerState extends ComposerSnapshot {
  previewOpen: boolean;
  formatMenuOpen: boolean;
  lensPanelMode: LensPanelMode;
  refQuery: string;
}
export function createInitialComposerState(): ComposerState {
  return { ...emptyComposer(), previewOpen: false, formatMenuOpen: false, lensPanelMode: "closed", refQuery: "" };
}
/** Pure state transition, shared by restore, editor input and the UI toggles. */
export function updateComposerState<K extends keyof ComposerState>(state: ComposerState, field: K,
  value: ComposerState[K] | ((previous: ComposerState[K]) => ComposerState[K])): ComposerState {
  return { ...state, [field]: typeof value === "function" ? value(state[field]) : value };
}
export function hasComposerContent(state: ComposerSnapshot): boolean { return state.body.trim().length > 0; }
