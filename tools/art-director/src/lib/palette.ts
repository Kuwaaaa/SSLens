export interface PaletteColor {
  color: string;
  coverage: number;
}

interface WeightedColor {
  red: number;
  green: number;
  blue: number;
  count: number;
}

interface ColorBox {
  colors: WeightedColor[];
  count: number;
}

function channelRange(colors: WeightedColor[], channel: "red" | "green" | "blue"): number {
  const values = colors.map((color) => color[channel]);
  return Math.max(...values) - Math.min(...values);
}

function splitBox(box: ColorBox): [ColorBox, ColorBox] | null {
  if (box.colors.length < 2) return null;
  const channels: Array<"red" | "green" | "blue"> = ["red", "green", "blue"];
  const channel = channels.sort((a, b) => channelRange(box.colors, b) - channelRange(box.colors, a))[0]!;
  const colors = [...box.colors].sort((a, b) => a[channel] - b[channel]);
  const midpoint = box.count / 2;
  let running = 0;
  let splitIndex = 1;
  for (let index = 0; index < colors.length - 1; index += 1) {
    running += colors[index]!.count;
    if (running >= midpoint) {
      splitIndex = index + 1;
      break;
    }
  }
  const left = colors.slice(0, splitIndex);
  const right = colors.slice(splitIndex);
  if (right.length === 0) return null;
  const total = (items: WeightedColor[]) => items.reduce((sum, color) => sum + color.count, 0);
  return [{ colors: left, count: total(left) }, { colors: right, count: total(right) }];
}

function toHex(value: number): string {
  return Math.round(value).toString(16).padStart(2, "0");
}

export function dominantColors(rgb: Uint8Array, colorCount = 6): PaletteColor[] {
  if (rgb.length < 3 || colorCount < 1) return [];
  const quantized = new Map<number, WeightedColor>();
  let total = 0;
  for (let index = 0; index + 2 < rgb.length; index += 3) {
    const red = rgb[index]!;
    const green = rgb[index + 1]!;
    const blue = rgb[index + 2]!;
    const key = (red >> 3) << 10 | (green >> 3) << 5 | (blue >> 3);
    const entry = quantized.get(key);
    if (entry) {
      entry.red += red;
      entry.green += green;
      entry.blue += blue;
      entry.count += 1;
    } else {
      quantized.set(key, { red, green, blue, count: 1 });
    }
    total += 1;
  }
  const colors = [...quantized.values()].map((color) => ({
    red: color.red / color.count,
    green: color.green / color.count,
    blue: color.blue / color.count,
    count: color.count,
  }));
  const boxes: ColorBox[] = [{ colors, count: total }];
  while (boxes.length < colorCount) {
    boxes.sort((a, b) => {
      const aRange = Math.max(channelRange(a.colors, "red"), channelRange(a.colors, "green"), channelRange(a.colors, "blue"));
      const bRange = Math.max(channelRange(b.colors, "red"), channelRange(b.colors, "green"), channelRange(b.colors, "blue"));
      return bRange * b.count - aRange * a.count;
    });
    const index = boxes.findIndex((box) => box.colors.length > 1);
    if (index < 0) break;
    const split = splitBox(boxes[index]!);
    if (!split) break;
    boxes.splice(index, 1, ...split);
  }
  return boxes.map((box) => {
    const sums = box.colors.reduce((result, color) => ({
      red: result.red + color.red * color.count,
      green: result.green + color.green * color.count,
      blue: result.blue + color.blue * color.count,
    }), { red: 0, green: 0, blue: 0 });
    return {
      color: `#${toHex(sums.red / box.count)}${toHex(sums.green / box.count)}${toHex(sums.blue / box.count)}`,
      coverage: Number((box.count / total).toFixed(4)),
    };
  }).sort((a, b) => b.coverage - a.coverage);
}
