/** A clear color still says what it stands in for, so shades of it can be mixed. */
const HEX = /^#[0-9a-f]{6}(?:00)?$/iu;

export const isClear = (color: string) => /^#[0-9a-f]{6}00$/iu.test(color);

const channels = (color: string) =>
  [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));

const hex = (value: number) =>
  Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0");

/** `over` painted on `base` at this opacity. Terminals have no alpha, so fades are mixed by hand. */
export function mix(base: string, over: string, opacity: number) {
  if (opacity <= 0 && isClear(base)) return base;
  if (!HEX.test(base) || !HEX.test(over)) return opacity >= 0.5 ? over : base;
  const from = channels(base);
  const to = channels(over);
  return `#${from.map((value, index) => hex(value + (to[index]! - value) * opacity)).join("")}`;
}

/** The same color, lighter by this factor. */
export function brighten(color: string, factor: number) {
  if (!HEX.test(color)) return color;
  return `#${channels(color)
    .map((value) => hex(value * factor))
    .join("")}`;
}

/** The color at `position`, from 0 to 1, along these stops. */
export function gradientAt(stops: readonly string[], position: number) {
  const at = Math.max(0, Math.min(1, position)) * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.floor(at));
  return mix(stops[index]!, stops[index + 1]!, at - index);
}
