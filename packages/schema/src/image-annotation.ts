// Vector annotation content is independent of the image anchor. No bitmap is stored.
export interface ImageIdentity {
  src: string;
  sources: string[];
  occurrence: number;
  alt: string;
  naturalWidth: number;
  naturalHeight: number;
}

export interface AnnotationPoint { x: number; y: number }
interface AnnotationTransform { id: string; x: number; y: number; rotation: number; color: string }
export interface ImageStroke extends AnnotationTransform {
  type: "stroke";
  points: AnnotationPoint[];
  width: number; // fraction of image width
}
export interface ImageText extends AnnotationTransform {
  type: "text";
  text: string;
  fontSize: number; // fraction of image width
}
export type ImageAnnotationObject = ImageStroke | ImageText;
export interface ImageAnnotation {
  version: 1;
  objects: ImageAnnotationObject[]; // array order is drawing order
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const finite = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const http = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length > 2048) return false;
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password; } catch { return false; }
};
export function validateImageIdentity(value: unknown): ImageIdentity | null {
  if (!object(value) || !http(value.src) || !Array.isArray(value.sources) || value.sources.length > 8 || !value.sources.every(http)) return null;
  if (!Number.isInteger(value.occurrence) || !finite(value.occurrence, 0, 10000)) return null;
  if (typeof value.alt !== "string" || value.alt.length > 512) return null;
  if (!Number.isInteger(value.naturalWidth) || !finite(value.naturalWidth, 1, 100000) || !Number.isInteger(value.naturalHeight) || !finite(value.naturalHeight, 1, 100000)) return null;
  return { src: value.src, sources: [...new Set(value.sources)], occurrence: value.occurrence, alt: value.alt, naturalWidth: value.naturalWidth, naturalHeight: value.naturalHeight };
}
export function validateImageAnnotation(value: unknown): ImageAnnotation | null {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.objects) || value.objects.length < 1 || value.objects.length > 100) return null;
  const objects: ImageAnnotationObject[] = [];
  const ids = new Set<string>();
  let pointCount = 0;
  let textCount = 0;
  for (const item of value.objects) {
    if (!object(item) || typeof item.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(item.id) || ids.has(item.id)) return null;
    if (!finite(item.x, 0, 1) || !finite(item.y, 0, 1) || !finite(item.rotation, -180, 180) || typeof item.color !== "string" || !/^#[a-fA-F0-9]{6}$/.test(item.color)) return null;
    ids.add(item.id);
    const base = { id: item.id, x: item.x, y: item.y, rotation: item.rotation, color: item.color };
    if (item.type === "stroke") {
      if (!finite(item.width, 0.001, 0.05) || !Array.isArray(item.points) || item.points.length < 2 || item.points.length > 2000) return null;
      pointCount += item.points.length;
      if (pointCount > 20000) return null;
      const points: AnnotationPoint[] = [];
      for (const point of item.points) {
        if (!object(point) || !finite(point.x, -1, 1) || !finite(point.y, -1, 1)) return null;
        points.push({ x: point.x, y: point.y });
      }
      objects.push({ ...base, type: "stroke", points, width: item.width });
    } else if (item.type === "text") {
      if (typeof item.text !== "string" || !item.text.trim() || item.text.length > 500 || !finite(item.fontSize, 0.01, 0.15)) return null;
      textCount += item.text.length;
      if (textCount > 5000) return null;
      objects.push({ ...base, type: "text", text: item.text, fontSize: item.fontSize });
    } else return null;
  }
  return { version: 1, objects };
}
