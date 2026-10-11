import type { AnnotationPoint, ImageAnnotationObject } from "@lumen/schema";

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const normalizeRotation = (value: number) => ((value + 180) % 360 + 360) % 360 - 180;
export function rotatePoint(point: AnnotationPoint, rotation: number, ratio: number): AnnotationPoint {
  const angle = rotation * Math.PI / 180;
  // Work in isotropic image-width units, not the stretched unit square.
  return { x: point.x * Math.cos(angle) - point.y / ratio * Math.sin(angle), y: (point.x * Math.sin(angle) + point.y / ratio * Math.cos(angle)) * ratio };
}
export function localPoint(point: AnnotationPoint, object: ImageAnnotationObject, ratio: number): AnnotationPoint {
  return rotatePoint({ x: point.x - object.x, y: point.y - object.y }, -object.rotation, ratio);
}
export function objectBounds(object: ImageAnnotationObject, ratio: number) {
  if (object.type === "text") {
    const lines = object.text.split("\n");
    return { x: 0, y: -object.fontSize * ratio, width: Math.max(...lines.map((line) => Array.from(line).reduce((n, char) => n + (/[^\x00-\xff]/.test(char) ? 1 : 0.65), 0))) * object.fontSize, height: lines.length * object.fontSize * 1.25 * ratio };
  }
  const xs = object.points.map((point) => point.x), ys = object.points.map((point) => point.y);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}
export function hitObject(objects: ImageAnnotationObject[], point: AnnotationPoint, ratio: number): ImageAnnotationObject | null {
  for (const object of [...objects].reverse()) {
    const p = localPoint(point, object, ratio);
    if (object.type === "text") {
      const bounds = objectBounds(object, ratio);
      if (p.x >= bounds.x - 0.01 && p.x <= bounds.x + bounds.width + 0.01 && p.y >= bounds.y - 0.01 * ratio && p.y <= bounds.y + bounds.height + 0.01 * ratio) return object;
    } else {
      for (let i = 1; i < object.points.length; i++) {
        const a = object.points[i - 1], b = object.points[i];
        const dx = b.x - a.x, dy = (b.y - a.y) / ratio;
        const t = clamp(((p.x - a.x) * dx + (p.y - a.y) / ratio * dy) / (dx * dx + dy * dy || 1));
        if (Math.hypot(p.x - a.x - t * dx, (p.y - a.y) / ratio - t * dy) <= object.width / 2 + 0.012) return object;
      }
    }
  }
  return null;
}

export interface AnnotationHistory { past: ImageAnnotationObject[][]; present: ImageAnnotationObject[]; future: ImageAnnotationObject[][] }
export function commitObjects(history: AnnotationHistory, objects: ImageAnnotationObject[]): AnnotationHistory {
  return { past: [...history.past, history.present].slice(-50), present: objects, future: [] };
}
export function undoObjects(history: AnnotationHistory): AnnotationHistory {
  if (!history.past.length) return history;
  return { past: history.past.slice(0, -1), present: history.past[history.past.length - 1], future: [history.present, ...history.future] };
}
export function redoObjects(history: AnnotationHistory): AnnotationHistory {
  if (!history.future.length) return history;
  return { past: [...history.past, history.present], present: history.future[0], future: history.future.slice(1) };
}
