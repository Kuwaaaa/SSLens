export interface ColorSample { color: string; where: string }
export interface MotionSample { selector: string; duration: number | string; easing: string }
export interface MediaSample { path: string; sha256?: string; signature?: number[]; palette?: string[] }

interface Lab { l: number; a: number; b: number }

function parseColor(value: string): [number, number, number] | null {
  const hex = value.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) return [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)];
  const rgb = value.match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/i);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

function rgbToLab(value: string): Lab | null {
  const rgb = parseColor(value);
  if (!rgb) return null;
  const linear = rgb.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  const x = (linear[0]! * 0.4124 + linear[1]! * 0.3576 + linear[2]! * 0.1805) / 0.95047;
  const y = (linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722);
  const z = (linear[0]! * 0.0193 + linear[1]! * 0.1192 + linear[2]! * 0.9505) / 1.08883;
  const f = (component: number) => component > 0.008856 ? Math.cbrt(component) : 7.787 * component + 16 / 116;
  return { l: 116 * f(y) - 16, a: 500 * (f(x) - f(y)), b: 200 * (f(y) - f(z)) };
}

export function deltaE2000(firstColor: string, secondColor: string): number | null {
  const first = rgbToLab(firstColor);
  const second = rgbToLab(secondColor);
  if (!first || !second) return null;
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const degrees = (radiansValue: number) => radiansValue * 180 / Math.PI;
  const c1 = Math.hypot(first.a, first.b);
  const c2 = Math.hypot(second.a, second.b);
  const cBar = (c1 + c2) / 2;
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
  const a1 = (1 + g) * first.a;
  const a2 = (1 + g) * second.a;
  const cp1 = Math.hypot(a1, first.b);
  const cp2 = Math.hypot(a2, second.b);
  const hp = (a: number, b: number) => {
    const angle = degrees(Math.atan2(b, a));
    return angle < 0 ? angle + 360 : angle;
  };
  const h1 = hp(a1, first.b);
  const h2 = hp(a2, second.b);
  const dL = second.l - first.l;
  const dC = cp2 - cp1;
  let dh = h2 - h1;
  if (cp1 * cp2 === 0) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(cp1 * cp2) * Math.sin(radians(dh / 2));
  const lBar = (first.l + second.l) / 2;
  const cpBar = (cp1 + cp2) / 2;
  let hBar = h1 + h2;
  if (cp1 * cp2 === 0) hBar = h1 + h2;
  else if (Math.abs(h1 - h2) <= 180) hBar /= 2;
  else hBar = hBar < 360 ? (hBar + 360) / 2 : (hBar - 360) / 2;
  const t = 1 - 0.17 * Math.cos(radians(hBar - 30)) + 0.24 * Math.cos(radians(2 * hBar))
    + 0.32 * Math.cos(radians(3 * hBar + 6)) - 0.20 * Math.cos(radians(4 * hBar - 63));
  const sL = 1 + 0.015 * (lBar - 50) ** 2 / Math.sqrt(20 + (lBar - 50) ** 2);
  const sC = 1 + 0.045 * cpBar;
  const sH = 1 + 0.015 * cpBar * t;
  const rt = -2 * Math.sqrt(cpBar ** 7 / (cpBar ** 7 + 25 ** 7))
    * Math.sin(radians(60 * Math.exp(-(((hBar - 275) / 25) ** 2))));
  const l = dL / sL;
  const c = dC / sC;
  const h = dH / sH;
  return Math.sqrt(l * l + c * c + h * h + rt * c * h);
}

export function colorEchoes(palette: ColorSample[], tokens: ColorSample[], threshold = 6): Array<{
  palette: ColorSample; token: ColorSample; deltaE: number;
}> {
  return palette.flatMap((left) => tokens.flatMap((right) => {
    const delta = deltaE2000(left.color, right.color);
    return delta !== null && delta < threshold
      ? [{ palette: left, token: right, deltaE: Number(delta.toFixed(3)) }] : [];
  })).sort((a, b) => a.deltaE - b.deltaE);
}

export function sharedMotionTokens(samples: MotionSample[]): Array<{
  duration: number | string; easing: string; components: string[];
}> {
  const groups = new Map<string, { duration: number | string; easing: string; components: Set<string> }>();
  for (const sample of samples) {
    const key = JSON.stringify([sample.duration, sample.easing]);
    const group = groups.get(key) ?? { duration: sample.duration, easing: sample.easing, components: new Set<string>() };
    group.components.add(sample.selector);
    groups.set(key, group);
  }
  return [...groups.values()].filter((group) => group.components.size > 1)
    .map((group) => ({ duration: group.duration, easing: group.easing, components: [...group.components].sort() }));
}

export function sequenceDistance(first: number[], second: number[]): number | null {
  if (!first.length || first.length !== second.length) return null;
  return first.reduce((sum, value, index) => sum + Math.abs(value - second[index]!), 0) / first.length;
}

export function repeatedMedia(samples: MediaSample[]): { exact: unknown[]; possibleRegrades: unknown[] } {
  const exact = new Map<string, string[]>();
  for (const sample of samples) if (sample.sha256) exact.set(sample.sha256, [...(exact.get(sample.sha256) ?? []), sample.path]);
  const possibleRegrades: unknown[] = [];
  for (let left = 0; left < samples.length; left += 1) for (let right = left + 1; right < samples.length; right += 1) {
    const a = samples[left]!;
    const b = samples[right]!;
    if (!a.signature || !b.signature || a.sha256 === b.sha256) continue;
    const distance = sequenceDistance(a.signature, b.signature);
    if (distance !== null && distance < 8 && JSON.stringify(a.palette) !== JSON.stringify(b.palette)) {
      possibleRegrades.push({ first: a.path, second: b.path, grayscaleDistance: Number(distance.toFixed(3)) });
    }
  }
  return {
    exact: [...exact.entries()].filter(([, paths]) => paths.length > 1).map(([sha256, paths]) => ({ sha256, paths })),
    possibleRegrades,
  };
}
