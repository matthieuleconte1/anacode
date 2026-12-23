/**
 * The curves behind opencode's terminal motion, ported from `packages/tui/src/ui/spinner.ts` and
 * `component/tab-pulse.tsx` of anomalyco/opencode (MIT). See NOTICE.
 */

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export const smootherstep = (value: number) => {
  const x = clamp(value);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

/** Leaves at full speed and lands softly, so a move answers the key at once. */
export const settle = (value: number) => 1 - (1 - clamp(value)) ** 3;

/** Constant speed with a soft start and stop. */
export const coast = (value: number) => {
  const ramp = 0.2;
  const x = clamp(value);
  if (x < ramp) return (x * x) / (2 * ramp * (1 - ramp));
  if (x > 1 - ramp) return 1 - ((1 - x) * (1 - x)) / (2 * ramp * (1 - ramp));
  return (x - ramp / 2) / (1 - ramp);
};

/** How strongly a sweep whose front is at `front` lights the cell at `column`. */
export const sweepIntensity = (column: number, front: number, head: number, tail: number) => {
  const distance = front - column;
  return smootherstep(distance < 0 ? 1 + distance / head : 1 - distance / tail);
};

export const SCANNER_WIDTH = 8;
const HOLD_START = 30;
const HOLD_END = 9;
/** Opacity of the lead block and of the trail behind it. */
const TRAIL = [1, 0.9, 0.65, 0.65 ** 2, 0.65 ** 3, 0.65 ** 4] as const;
const INACTIVE = 0.6;
const MINIMUM_FADE = 0.3;
export const SCANNER_FRAMES = SCANNER_WIDTH + HOLD_END + (SCANNER_WIDTH - 1) + HOLD_START;

export interface ScannerCell {
  /** Part of the moving block or its trail; the rest are resting dots. */
  readonly lit: boolean;
  readonly opacity: number;
  /** The block right behind the lead glows a little brighter than the color itself. */
  readonly glow: boolean;
}

/** A block that runs right, rests, runs back, and rests longer while the dots dim. */
export function scannerCells(frame: number): readonly ScannerCell[] {
  const step = ((frame % SCANNER_FRAMES) + SCANNER_FRAMES) % SCANNER_FRAMES;
  const width = SCANNER_WIDTH;
  const backward = width - 1;
  const holdingEnd = step >= width && step < width + HOLD_END;
  const moving = step < width || (step >= width + HOLD_END && step < width + HOLD_END + backward);
  const forward = step < width + HOLD_END;
  const moved = forward ? step : step - width - HOLD_END;
  const held = holdingEnd ? step - width : step - width - HOLD_END - backward;
  const lead = moving ? (forward ? step : width - 2 - moved) : holdingEnd ? width - 1 : 0;
  const fade = moving
    ? MINIMUM_FADE +
      Math.min(moved / Math.max(1, (forward ? width : backward) - 1), 1) * (1 - MINIMUM_FADE)
    : Math.max(
        MINIMUM_FADE,
        1 - Math.min(held / (holdingEnd ? HOLD_END : HOLD_START), 1) * (1 - MINIMUM_FADE),
      );
  return Array.from({ length: width }, (_, cell) => {
    const behind = forward ? lead - cell : cell - lead;
    const index = moving ? behind : behind + held;
    const opacity = index >= 0 ? TRAIL[index] : undefined;
    return opacity === undefined
      ? { lit: false, opacity: INACTIVE * fade, glow: false }
      : { lit: true, opacity, glow: index === 1 };
  });
}
