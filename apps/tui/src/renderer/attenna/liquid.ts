import {
  clamp,
  dye,
  ease,
  flow,
  sine,
  sinking,
  type Canvas,
  type LightFrame,
} from "./lightTools.ts";

/** Drops that leave the pool: place across, seconds in the air, first jump, height, and size. */
const DROPS = [
  [-0.3, 3.4, 0.1, 0.5, 0.1],
  [0.27, 3.9, 0.22, 0.6, 0.115],
  [0.03, 4.6, 0.38, 0.46, 0.13],
  [-0.12, 2.9, 0.62, 0.7, 0.062],
  [0.4, 3.1, 0.75, 0.36, 0.08],
  [-0.42, 4.2, 0.9, 0.62, 0.085],
  [0.15, 2.6, 1.15, 0.78, 0.045],
  [-0.22, 2.3, 1.5, 0.3, 0.05],
] as const;
/** How near two bodies of liquid pull each other into one. */
const PULL = 0.16;

/** How far each pixel is from the liquid, below zero inside it. Kept to read its slope. */
let depths = new Float32Array(0);

const LEVEL = 0.79;

/**
 * A pool rises from the bottom, and drops leave it, stretch, meet, and fall back. The reply lets them
 * all fall, and the pool sinks out of the screen.
 */
export function paintLiquid(
  pixels: Uint8Array,
  { width, height, aspect }: Canvas,
  colors: Float32Array,
  { time, gone }: LightFrame,
) {
  const leaving = ease((gone - 0.66) / 0.34);
  // It comes up past its level, sinks, and settles, as a splash does.
  const risen = 1 - Math.exp(-time * 4.2) * Math.cos(time * 5.2);
  const sunk = ease((gone - 0.12) / 0.7);
  const surface = LEVEL + (1.12 - LEVEL) * (1 - Math.min(1.25, risen)) + (1.03 - LEVEL) * sunk;
  const slosh = 0.016 + 0.05 * Math.exp(-time * 1.3) + 0.02 * sinking(gone);

  const drops = DROPS.map(([place, seconds, delay, leap, size], index) => {
    const turn = Math.max(0, time - delay) / seconds;
    const lift = Math.sin(Math.PI * (turn % 1)) ** 0.85;
    const fall = clamp((gone - index * 0.018) / 0.42) ** 2;
    const hop = 0.06 * Math.sin(Math.floor(turn) * 2.4 + index);
    const y = surface + size * 1.1 - leap * lift;
    return {
      x: (place + hop + 0.025 * Math.sin(time * 0.9 + index * 2)) * aspect,
      y: y + (surface + size * 1.4 - y) * fall,
      radius: size * (0.75 + 0.25 * lift),
    };
  });

  if (depths.length !== width * height) depths = new Float32Array(width * height);
  const surge = Float64Array.from({ length: width }, (_, column) => {
    const x = ((column + 0.5) / width - 0.5) * aspect;
    return (
      slosh * Math.sin(x * 3.1 + 0.6) * Math.cos(time * 3.3) +
      slosh * 0.6 * Math.sin(x * 6.3 - time * 2.1)
    );
  });
  for (let row = 0, at = 0; row < height; row += 1) {
    const y = (row + 0.5) / height;
    for (let column = 0; column < width; column += 1, at += 1) {
      const x = ((column + 0.5) / width - 0.5) * aspect;
      let depth =
        surface -
        y +
        surge[column]! +
        0.014 * sine(x * 9 + y * 7 + time * 2.6) * sine(y * 11 - x * 4 - time * 1.9);
      for (const drop of drops) {
        const dx = x - drop.x;
        const dy = y - drop.y;
        const apart = Math.sqrt(dx * dx + dy * dy) - drop.radius;
        const near = PULL - Math.abs(depth - apart);
        depth = Math.min(depth, apart) - (near > 0 ? (near * near) / (4 * PULL) : 0);
      }
      depths[at] = depth;
    }
  }

  const level = ease(time / 0.2) * (1 - leaving);
  const flare = sinking(gone);
  const splash = 1 - (1 - clamp(time / 0.9)) ** 2.4;
  const splashLevel = 0.55 * ease(time / 0.06) * (1 - ease((time - 0.15) / 0.7));
  for (let row = 0, spotAt = 0; row < height; row += 1) {
    const y = (row + 0.5) / height;
    const above = row > 0 ? width : 0;
    const below = row < height - 1 ? width : 0;
    for (let column = 0; column < width; column += 1, spotAt += 1) {
      const at = spotAt * 4;
      const x = ((column + 0.5) / width - 0.5) * aspect;
      const depth = depths[spotAt]!;
      const inside = clamp(0.5 - depth / 0.014);
      const rim = Math.exp(-Math.abs(depth) / 0.016);
      const glow = depth > 0 ? Math.exp(-depth / 0.055) : 1;
      let alpha = (inside * 0.36 + rim * 0.5 + (1 - inside) * glow * 0.34) * level;
      let white = 0;
      if (splashLevel > 0) {
        const off =
          (Math.hypot(x, y - 0.88) - 0.05 - splash * aspect * 0.75) / (0.04 + splash * 0.1);
        const ring = Math.exp(-off * off) * splashLevel;
        alpha += ring;
        white += ring * ring * 0.5;
      }
      if (alpha < 0.004) {
        pixels[at + 3] = 0;
        continue;
      }
      if (depth < 0.02) {
        // The slope of the surface, which is steep at the edge and flat where the liquid is thick.
        const slopeX =
          depths[spotAt + (column < width - 1 ? 1 : 0)]! - depths[spotAt - (column > 0 ? 1 : 0)]!;
        const slopeY = depths[spotAt + below]! - depths[spotAt - above]!;
        const steep = 1 - clamp(-depth / 0.1);
        const scale = (steep * height) / 2;
        const tiltX = slopeX * scale;
        const tiltY = slopeY * scale;
        const facing =
          -0.5 * tiltX -
          0.68 * tiltY +
          0.54 * Math.sqrt(Math.max(0, 1 - tiltX * tiltX - tiltY * tiltY));
        const glint = facing > 0.8 ? ((facing - 0.8) / 0.2) ** 2 : 0;
        // Light that went through comes out on the far side.
        const through = Math.max(0, -facing) * steep;
        white += (Math.min(1, glint) * 0.75 + through * 0.18) * inside;
        alpha += (Math.min(1, glint) * 0.4 + through * 0.3) * inside * level;
      }
      alpha += flare * (rim * 0.4 + glow * 0.14 * (1 - inside)) * (1 - leaving);
      white += rim * flare * 0.4;
      flow(x, y, time);
      dye(pixels, at, colors, time, alpha, white);
    }
  }
}
