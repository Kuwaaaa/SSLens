import type { RegionAnchor, RegionRect } from "@lumen/schema";

/** Host owns target identity and coordinate conversion; common UI owns the gesture. */
export interface RegionTarget {
  bounds: RegionRect;
  capture(rect: RegionRect): RegionAnchor | null;
}
export interface RegionAdapter {
  pick(x: number, y: number): RegionTarget | null;
  resolve(anchor: RegionAnchor): DOMRect | null;
  jump(anchor: RegionAnchor): void;
}
