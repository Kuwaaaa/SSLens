export interface SelectionDraft {
  range: Range;
  text: string;
  rect: DOMRect;
}

export interface ActiveLensStack {
  rootId: string;
  clusterIds: string[];
}

export interface CardPosition {
  top: number;
  left: number;
}

export interface CompanionEmojiBurst {
  id: string;
  userId?: string;
  emoji: string;
  edge: "left" | "right";
  y: number;
}

export interface CompanionChatMessage {
  run?: number;
  id: string;
  clientId?: string;
  delivery?: "pending" | "failed";
  history?: boolean;
  userId: string;
  handle: string;
  body: string;
  at: number;
}

export type WsBridgeEvent =
  | { namespace: "lumen.ws"; type: "open" }
  | { namespace: "lumen.ws"; type: "close"; code?: number; reason?: string; wasClean?: boolean }
  | { namespace: "lumen.ws"; type: "error"; error?: string }
  | { namespace: "lumen.ws"; type: "message"; data: string };
