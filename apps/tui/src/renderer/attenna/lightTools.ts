export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const ease = (value: number) => {
  const x = clamp(value);
  return x * x * (3 - 2 * x);
};

/** Leaves within a frame or two, moves fast, and lands softly. */
export const snap = (value: number) => 1 - (1 - clamp(value) ** 1.4) ** 3.6;

/** Every pixel needs seven sines, and reading them from a table is what makes 60 frames possible. */
const SINES = Float32Array.from({ length: 4_096 }, (_, index) =>
  Math.sin((index / 4_096) * 2 * Math.PI),
);
const PER_RADIAN = 4_096 / (2 * Math.PI);
export const sine = (angle: number) => SINES[(angle * PER_RADIAN) & 4_095]!;

/** Red, green, and blue for 256 places along the colors, there and back so they never jump. */
export function lightColors(stops: readonly string[]): Float32Array {
  const table = new Float32Array(256 * 3);
  for (let index = 0; index < 256; index += 1) {
    const at = (1 - Math.abs(index / 128 - 1)) * (stops.length - 1);
    const from = Math.min(stops.length - 2, Math.floor(at));
    for (let channel = 0; channel < 3; channel += 1) {
      const read = (stop: string) =>
        Number.parseInt(stop.slice(1 + channel * 2, 3 + channel * 2), 16);
      const start = read(stops[from]!);
      table[index * 3 + channel] = start + (read(stops[from + 1]!) - start) * ease(at - from);
    }
  }
  return table;
}

/** Where the waves bend one spot to, and how high the surface is there: `u`, `v`, and the swell. */
export const spot = new Float64Array(3);
export function flow(x: number, y: number, time: number) {
  let u = x * 1.5 + 0.62 * sine(3.4 * y + time * 1.05 + 1);
  let v = y * 1.7 + 0.56 * sine(1.8 * u - time * 0.85 + 2);
  u += 0.34 * sine(3.7 * v + time * 1.3 + 2);
  v += 0.3 * sine(3.4 * u - time * 1.1 + 4);
  u += 0.2 * sine(5.9 * v - time * 1.5 + 3);
  spot[0] = u;
  spot[1] = v;
  spot[2] = sine(u * 1.6 + v);
}

/** Colors the spot `flow` last found, with the bright folds a liquid has where it turns. */
export function dye(
  pixels: Uint8Array,
  at: number,
  colors: Float32Array,
  time: number,
  alpha: number,
  white: number,
) {
  const u = spot[0]!;
  const v = spot[1]!;
  const fold = sine(u * 2.7 - v * 1.9 + time * 0.6);
  const sheen = fold > 0 ? fold ** 6 : 0;
  const shine = clamp(white + sheen * 0.42);
  const color = (((u * 0.17 + v * 0.13 + time * 0.07) * 256) & 255) * 3;
  for (let channel = 0; channel < 3; channel += 1) {
    const value = colors[color + channel]!;
    pixels[at + channel] = value + (255 - value) * shine;
  }
  pixels[at + 3] = 255 * Math.min(0.92, alpha * (0.74 + 0.26 * spot[2]! + sheen * 0.3));
}

export interface Canvas {
  readonly width: number;
  readonly height: number;
  readonly aspect: number;
}

export interface LightFrame {
  /** Seconds since it began. */
  readonly time: number;
  /** From 0, when the reply lets go of the light, to 1, when it is out. */
  readonly gone: number;
}

/** Red, green, blue, and strength of every pixel, for lights made of many small ones. */
let layer = new Float32Array(0);

export function clearGlow({ width, height }: Canvas) {
  if (layer.length === width * height * 4) layer.fill(0);
  else layer = new Float32Array(width * height * 4);
}

/** Adds a round light. `x` counts from the middle and all sizes are shares of the height. */
export function addGlow(
  { width, height }: Canvas,
  colors: Float32Array,
  light: {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    /** How far its edge fades, from a hard dot to a haze. */
    readonly soft: number;
    /** Its place along the colors, which repeat every 1. */
    readonly hue: number;
    readonly level: number;
    readonly white?: number;
  },
) {
  if (light.level < 0.004) return;
  const centerX = width / 2 + light.x * height;
  const centerY = light.y * height;
  // Never smaller than a pixel, or it would blink as it moves.
  const radius = Math.max(0.45, light.radius * height);
  const soft = Math.max(0.9, light.soft * height);
  const reach = radius + soft;
  const color = ((light.hue * 256) & 255) * 3;
  const white = light.white ?? 0;
  const lastRow = Math.min(height - 1, Math.floor(centerY + reach));
  const lastColumn = Math.min(width - 1, Math.floor(centerX + reach));
  for (let row = Math.max(0, Math.ceil(centerY - reach - 0.5)); row <= lastRow; row += 1)
    for (
      let column = Math.max(0, Math.ceil(centerX - reach - 0.5));
      column <= lastColumn;
      column += 1
    ) {
      const dx = column + 0.5 - centerX;
      const dy = row + 0.5 - centerY;
      const near = clamp((reach - Math.sqrt(dx * dx + dy * dy)) / soft);
      if (near === 0) continue;
      const strength = near * near * (3 - 2 * near) * light.level;
      const at = (row * width + column) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const value = colors[color + channel]!;
        layer[at + channel]! += (value + (255 - value) * white * near) * strength;
      }
      layer[at + 3]! += strength;
    }
}

/** Adds light to one pixel, by where its bytes start. */
export function addPoint(
  at: number,
  colors: Float32Array,
  hue: number,
  strength: number,
  white: number,
) {
  const color = ((hue * 256) & 255) * 3;
  for (let channel = 0; channel < 3; channel += 1) {
    const value = colors[color + channel]!;
    layer[at + channel]! += (value + (255 - value) * white) * strength;
  }
  layer[at + 3]! += strength;
}

/** Writes the added lights. Where they pile up they turn white instead of flat. */
export function pourGlow(pixels: Uint8Array) {
  for (let at = 0; at < layer.length; at += 4) {
    const strength = layer[at + 3]!;
    if (strength < 0.004) {
      pixels[at + 3] = 0;
      continue;
    }
    const over = clamp((strength - 0.8) * 0.3);
    for (let channel = 0; channel < 3; channel += 1) {
      const value = layer[at + channel]! / strength;
      pixels[at + channel] = value + (255 - value) * over;
    }
    pixels[at + 3] = 255 * Math.min(0.92, strength);
  }
}

/** How brightly the bottom edge shines as the light sinks into it. */
export const sinking = (gone: number) =>
  ease((gone - 0.3) / 0.25) * (1 - ease((gone - 0.62) / 0.38));

/** The last of every light: a glow along the bottom of the screen that narrows and goes out. */
export function addSinking(canvas: Canvas, colors: Float32Array, { time, gone }: LightFrame) {
  const level = sinking(gone);
  if (level === 0) return;
  const { width, height, aspect } = canvas;
  const tall = (0.13 - 0.08 * gone) * height;
  const reach = aspect * (0.75 - 0.35 * ease((gone - 0.45) / 0.55));
  for (let row = Math.max(0, Math.floor(height - tall * 3)); row < height; row += 1) {
    const down = (height - row - 0.5) / tall;
    const haze = Math.exp(-down * down * 1.4) * 0.6 + Math.exp(-down * 9) * 0.5;
    for (let column = 0; column < width; column += 1) {
      const x = ((column + 0.5) / width - 0.5) * aspect;
      const strength = haze * level * Math.exp(-((x / reach) ** 4) * 3);
      const color = (((x * 0.35 + time * 0.12 + 0.07 * sine(x * 5 + time * 2)) * 256) & 255) * 3;
      const white = Math.exp(-down * 9) * 0.6;
      const at = (row * width + column) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const value = colors[color + channel]!;
        layer[at + channel]! += (value + (255 - value) * white) * strength;
      }
      layer[at + 3]! += strength;
    }
  }
}
