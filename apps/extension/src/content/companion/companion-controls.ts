import type { CompanionExpressionRecord, CompanionListeningState, EffectsPolicy, ListeningCommand, CompanionExpression, LensAnchor } from "@lumen/schema";
export interface CompanionControls {
  selection: LensAnchor | null;
  onPreview: (fx: import("@lumen/schema").CompanionFx) => void;
  policy: EffectsPolicy; setPolicy: (policy: EffectsPolicy) => void;
  muted: string[]; toggleMute: (userId: string) => void;
  history: CompanionExpressionRecord[]; seen: Record<string, string[]>;
  onExpression: (expression: CompanionExpression) => void;
  onReplay: (event: CompanionExpressionRecord) => void;
  onLocate: (event: CompanionExpressionRecord) => void;
  onSeen: (id: string) => void;
  listening: CompanionListeningState; listeningError: string;
  onListening: (command: ListeningCommand) => void;
  peerAudio?: {share:(file:File,title:string)=>Promise<void>;busy:boolean;status:string;error:string;shareError?:string};
  audio: { enabled: boolean; playing: boolean; start: (playImmediately?: boolean) => void; stop: () => void; volume: number; setVolume: (volume: number) => void; error: string; position: number };
}
