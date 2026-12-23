import {
  addGlow,
  addPoint,
  addSinking,
  clamp,
  clearGlow,
  dye,
  ease,
  flow,
  pourGlow,
  sine,
  sinking,
  snap,
  spot,
  type Canvas,
  type LightFrame,
} from "./lightTools.ts";

/** The same number between 0 and 1 for the same place, so nothing jumps between frames. */
const scatter = (seed: number) => {
  const value = Math.sin(seed * 127.1 + 11.7) * 43_758.5453;
  return value - Math.floor(value);
};

/** Colors out of focus, drifting through each other. They flatten against the bottom at the end. */
const CLOUDS = [
  [-0.42, 0.86, 0.46, 0.02],
  [0.38, 0.82, 0.5, 0.24],
  [0.02, 0.98, 0.52, 0.42],
  [-0.18, 0.62, 0.36, 0.6],
  [0.24, 0.52, 0.34, 0.76],
  [-0.46, 0.42, 0.3, 0.9],
  [0.5, 0.38, 0.32, 0.12],
] as const;
export function paintBlur(
  pixels: Uint8Array,
  canvas: Canvas,
  colors: Float32Array,
  { time, gone }: LightFrame,
) {
  const { width, height, aspect } = canvas;
  clearGlow(canvas);
  for (const [index, [place, rest, size, hue]] of CLOUDS.entries()) {
    const risen = snap((time - index * 0.07) / 1.5);
    const fall = ease((gone - index * 0.02) / 0.6);
    const y =
      1.3 + (rest - 1.3) * risen + 0.09 * Math.sin(time * (0.7 + index * 0.09) + index * 1.9);
    const breath = 1 + 0.16 * Math.sin(time * 1.3 + index * 2.3);
    addGlow(canvas, colors, {
      x: (place + 0.13 * Math.sin(time * (0.55 + index * 0.07) + index * 2.6)) * aspect,
      y: y + (1.25 - y) * fall,
      radius: 0,
      soft: size * breath * (1.25 - 0.35 * fall),
      hue: hue + time * 0.05,
      level: 0.4 * ease(time / 0.4) * (1 - ease((gone - 0.45) / 0.4)),
      white: 0.12,
    });
  }
  addSinking({ width, height, aspect }, colors, { time, gone });
  pourGlow(pixels);
}

/** Curtains of light: how low each hangs, how high it reaches, its pace, and its color. */
const CURTAINS = [
  [0.84, 0.6, 0.8, 0.08],
  [0.93, 0.55, -1.1, 0.4],
  [1, 0.7, 0.55, 0.72],
] as const;
/** Northern lights: rays that rise from folds swaying along the bottom, and sink into it at the end. */
export function paintAurora(
  pixels: Uint8Array,
  canvas: Canvas,
  colors: Float32Array,
  frame: LightFrame,
) {
  const { time, gone } = frame;
  const { width, height, aspect } = canvas;
  clearGlow(canvas);
  for (const [index, [low, reach, pace, hue]] of CURTAINS.entries()) {
    const risen = snap((time - index * 0.12) / 0.9);
    const fall = ease((gone - index * 0.05) / 0.6);
    const level = 1.5 * risen * (1 - ease((gone - 0.45) / 0.35));
    if (level < 0.004) continue;
    const flowing = time * pace;
    for (let column = 0; column < width; column += 1) {
      const x = ((column + 0.5) / width - 0.5) * aspect;
      // The curtain folds over itself, so its rays crowd together and spread apart.
      const along = x * 2.1 + 0.55 * sine(x * 2.4 + flowing) + 0.25 * sine(x * 5.3 - flowing * 1.4);
      const rays =
        0.5 +
        0.28 * sine(along * 9 + flowing * 1.3 + index * 2) +
        0.22 * sine(along * 21 - flowing * 1.9);
      const sweep = 0.55 + 0.45 * sine(along * 1.7 - flowing * 0.9 + index * 1.4);
      const hem =
        low + 0.05 * sine(along * 2.6 + flowing * 0.7) + 0.02 * sine(x * 9 - flowing) + 0.14 * fall;
      const tall = reach * (0.45 + 0.55 * rays) * risen * (1 - 0.8 * fall);
      const bright = level * sweep * (0.35 + 0.65 * rays);
      const lowest = Math.min(height - 1, Math.floor((hem + 0.05) * height));
      for (let row = Math.max(0, Math.floor((hem - tall) * height)); row <= lowest; row += 1) {
        const up = (hem - (row + 0.5) / height) / tall;
        // Sharp along the hem, and gone little by little toward the top.
        const strength = up < 0 ? clamp(1 + (up * tall) / 0.05) ** 2 : (1 - clamp(up)) ** 1.35;
        addPoint(
          (row * width + column) * 4,
          colors,
          hue + x * 0.12 + Math.max(0, up) * 0.22 + time * 0.03,
          bright * strength,
          rays * clamp(1 - Math.abs(up) * 5) * 0.35,
        );
      }
    }
  }
  addSinking(canvas, colors, frame);
  pourGlow(pixels);
}

/** Ink let go in water: thin veils that curl over themselves as they climb, and settle at the end. */
export function paintInk(
  pixels: Uint8Array,
  canvas: Canvas,
  colors: Float32Array,
  frame: LightFrame,
) {
  const { time, gone } = frame;
  const { width, height, aspect } = canvas;
  clearGlow(canvas);
  const fall = ease(gone / 0.65);
  const level = 1.15 * (1 - ease((gone - 0.45) / 0.35));
  const front = 1.05 - 0.75 * snap(time / 2.4) * (1 - fall);
  const drift = time * 0.34 - fall * 0.5;
  for (let row = 0; row < height && level > 0; row += 1) {
    const y = (row + 0.5) / height;
    if (y < front - 0.2) continue;
    for (let column = 0; column < width; column += 1) {
      const x = ((column + 0.5) / width - 0.5) * aspect;
      let u = x * 2.2;
      let v = (y + drift) * 2.4;
      // Each turn bends the last one tighter, which is what rolls a veil into a curl.
      u += 0.75 * sine(v * 1.3 + time * 0.31);
      v += 0.6 * sine(u * 1.5 - time * 0.27 + 1.7);
      u += 0.42 * sine(v * 2.9 + time * 0.43 + 0.6);
      v += 0.34 * sine(u * 3.3 - time * 0.38 + 3.1);
      u += 0.2 * sine(v * 6.1 + time * 0.52 + 2.2);
      v += 0.13 * sine(u * 7.7 - time * 0.6);
      const plume = ease((y - front + 0.16 * sine(u * 1.1 + 0.8)) / 0.4);
      if (plume === 0) continue;
      const veil = Math.abs(sine(u * 1.9 + v * 0.8));
      const thread = Math.abs(sine(v * 2.3 - u * 1.1 + 0.9));
      const edge = (1 - veil) ** 5;
      const strand = (1 - thread) ** 9;
      const strength = (0.2 + 0.5 * (1 - veil) ** 1.5 + 0.95 * edge + 0.7 * strand) * plume * level;
      addPoint(
        (row * width + column) * 4,
        colors,
        u * 0.2 + v * 0.11 + time * 0.05,
        strength,
        edge * edge * 0.12 + strand * 0.1,
      );
    }
  }
  addSinking(canvas, colors, frame);
  pourGlow(pixels);
}

/** Where the floor of the pool would meet the sky. */
const HORIZON = 0.3;
/** Two fixed numbers for each of 256 tiles, which repeat far enough apart not to show. */
const TILES = Float32Array.from({ length: 512 }, (_, index) => scatter(index + 1));
/** Sunlight on the floor of a pool: a net of bright lines that never stops slipping. */
export function paintPool(
  pixels: Uint8Array,
  canvas: Canvas,
  colors: Float32Array,
  frame: LightFrame,
) {
  const { time, gone } = frame;
  const { width, height, aspect } = canvas;
  clearGlow(canvas);
  const fall = ease(gone / 0.6);
  const level = 1.25 * (1 - ease((gone - 0.42) / 0.33));
  // The light comes in from the near edge, and leaves by it.
  const front = 1.1 - 0.85 * snap(time / 1.7) * (1 - fall);
  for (let row = 0; row < height && level > 0; row += 1) {
    const y = (row + 0.5) / height;
    const lit = ease((y - front) / 0.3) * ease((y - HORIZON - 0.06) / 0.3);
    if (lit === 0) continue;
    const far = 0.62 / (y - HORIZON);
    for (let column = 0; column < width; column += 1) {
      const x = ((column + 0.5) / width - 0.5) * aspect;
      let u = x * far * 3.6;
      let v = far * 3.4 + time * 0.3;
      u += 0.24 * sine(v * 1.7 + time * 1.1) + 0.1 * sine(v * 4.3 - time * 1.6);
      v += 0.24 * sine(u * 1.5 - time * 0.9) + 0.1 * sine(u * 4.7 + time * 1.4);
      const tileX = Math.floor(u);
      const tileY = Math.floor(v);
      let first = 9;
      let second = 9;
      for (let downward = -1; downward <= 1; downward += 1)
        for (let sideways = -1; sideways <= 1; sideways += 1) {
          const tile = ((tileX + sideways) * 37 + (tileY + downward) * 101) & 255;
          const own = TILES[tile * 2]!;
          const other = TILES[tile * 2 + 1]!;
          const dx = tileX + sideways + 0.5 + 0.38 * sine(time * (0.7 + own) + other * 6.3) - u;
          const dy = tileY + downward + 0.5 + 0.38 * sine(time * (0.7 + other) + own * 6.3) - v;
          const apart = dx * dx + dy * dy;
          if (apart < first) {
            second = first;
            first = apart;
          } else if (apart < second) second = apart;
        }
      // The lines run where two points are equally far, and flare where they meet.
      const between = Math.sqrt(second) - Math.sqrt(first);
      const line = Math.exp(-between * 11);
      const veil = Math.exp(-between * 3);
      const flare = clamp(first * 1.5 - 0.35);
      addPoint(
        (row * width + column) * 4,
        colors,
        x * 0.2 + y * 0.35 + time * 0.045 + 0.07 * sine(u * 0.8 + v * 0.5),
        (0.07 + 0.26 * veil + 0.75 * line * (0.6 + flare)) * lit * level,
        line * (0.12 + 0.45 * flare),
      );
    }
  }
  addSinking(canvas, colors, frame);
  pourGlow(pixels);
}

/** The opening's drop again and again, each wave wider than the screen. They are drawn back at the end. */
export function paintRipples(
  pixels: Uint8Array,
  { width, height, aspect }: Canvas,
  colors: Float32Array,
  { time, gone }: LightFrame,
) {
  const pulled = ease(gone / 0.6);
  const widest = aspect * 0.62 + 0.75;
  const rings = Array.from({ length: 3 }, (_, index) => {
    const since = time - index * 0.95;
    const turn = since < 0 ? 0 : (since % 2.85) / 2.85;
    const spread = 1 - (1 - turn) ** 1.9;
    return {
      radius: (0.03 + spread * widest) * (1 - pulled),
      width: 0.035 + spread * 0.17,
      level: ease(turn / 0.05) * (1 - ease((turn - 0.35) / 0.65)) * (1 - ease((gone - 0.4) / 0.3)),
    };
  });
  const flare = sinking(gone);
  const pool = 0.5 * ease(time / 0.5) * (1 - ease(gone / 0.5));
  let at = 0;
  for (let row = 0; row < height; row += 1) {
    const y = (row + 0.5) / height;
    for (let column = 0; column < width; column += 1, at += 4) {
      const x = ((column + 0.5) / width - 0.5) * aspect;
      flow(x, y, time);
      const swell = spot[2]!;
      const distance = Math.hypot(x, y - 1) + 0.06 * swell;
      let alpha = pool * ease((y - 0.72 + 0.1 * swell) / 0.4);
      let white = 0;
      for (const ring of rings) {
        const off = (distance - ring.radius) / ring.width;
        if (off > 2.4 || off < -2.4) continue;
        const strength = Math.exp(-off * off) * ring.level;
        alpha += strength * 0.62;
        white += strength * strength * 0.3;
      }
      if (flare > 0) {
        const down = (1 - y) / (0.13 - 0.08 * gone);
        alpha += flare * Math.exp(-down * down) * 0.8 * Math.exp(-((x / aspect) ** 4) * 12);
        white += flare * Math.exp(-down * 5) * 0.5;
      }
      if (alpha < 0.004) pixels[at + 3] = 0;
      else dye(pixels, at, colors, time, alpha, white);
    }
  }
}
