import { paintAurora, paintBlur, paintRipples, paintInk, paintPool } from "./glows.ts";
import { paintLiquid } from "./liquid.ts";
import { clamp, dye, ease, flow, spot, type Canvas, type LightFrame } from "./lightTools.ts";

/** What the light is doing: greeting, or answering the first message of a chat until its reply. */
export type LightMoment = "open" | "ask";

export const OPEN_SECONDS = 2.9;
export const RELEASE_SECONDS = 1.5;

/** The lights a message can wake. `detail` is how many pixels they need for each row of text. */
export const LIGHTS = [
  { id: "liquid", detail: 4, paint: paintLiquid },
  { id: "blur", detail: 2, paint: paintBlur },
  { id: "aurora", detail: 5, paint: paintAurora },
  { id: "ink", detail: 5, strength: 0.66, paint: paintInk },
  { id: "pool", detail: 6, strength: 0.52, paint: paintPool },
  { id: "ripples", detail: 4, paint: paintRipples },
] as const satisfies readonly {
  readonly id: string;
  readonly detail: number;
  /** How visible it is beside an answer, when not as faint as the others. */
  readonly strength?: number;
  readonly paint: (
    pixels: Uint8Array,
    canvas: Canvas,
    colors: Float32Array,
    frame: LightFrame,
  ) => void;
}[];
export type Light = (typeof LIGHTS)[number];

/** Beside an answer the light stays in the background: slower, faint, and low on the screen. */
const QUIET = { pace: 0.7, strength: 0.42, from: 0.36, full: 0.95 };

/** Paints the light that waits for a reply. */
export function paintWaiting(
  light: Light,
  pixels: Uint8Array,
  canvas: Canvas,
  colors: Float32Array,
  { time, gone }: LightFrame,
) {
  light.paint(pixels, canvas, colors, { time: time * QUIET.pace, gone });
  const { width, height } = canvas;
  const most = "strength" in light ? light.strength : QUIET.strength;
  for (let row = 0; row < height; row += 1) {
    const y = (row + 0.5) / height;
    const strength = most * ease((y - QUIET.from) / (QUIET.full - QUIET.from));
    for (let at = row * width * 4 + 3; at < (row + 1) * width * 4; at += 4)
      pixels[at] = pixels[at]! * strength;
  }
}

/** What can be chosen, in the order it is offered. */
export const LIGHT_CHOICES = [
  { id: "surprise", name: "Surprise", detail: "A different one for each chat" },
  { id: "liquid", name: "Liquid", detail: "Drops that meet and fall back" },
  { id: "blur", name: "Blur", detail: "Soft colors out of focus" },
  { id: "aurora", name: "Aurora", detail: "Curtains of light that sway" },
  { id: "ink", name: "Ink", detail: "Veils that curl as in water" },
  { id: "pool", name: "Pool", detail: "Sunlight on the floor of a pool" },
  { id: "ripples", name: "Ripples", detail: "The opening's wave, again and again" },
] as const satisfies readonly {
  readonly id: Light["id"] | "surprise";
  readonly name: string;
  readonly detail: string;
}[];
export type LightChoice = (typeof LIGHT_CHOICES)[number]["id"];
export const isLightChoice = (value: unknown): value is LightChoice =>
  LIGHT_CHOICES.some(({ id }) => id === value);

let last: Light | undefined;
/** The light to show now. A surprise is never the one before it. */
export function nextLight(choice: LightChoice): Light {
  const others = LIGHTS.filter((light) => light !== last);
  last =
    LIGHTS.find(({ id }) => id === choice) ?? others[Math.floor(Math.random() * others.length)]!;
  return last;
}

/** A drop falls near the bottom. Its wave crosses the screen, and the color behind it drains. */
export function paintOpening(
  pixels: Uint8Array,
  { width, height, aspect }: Canvas,
  colors: Float32Array,
  time: number,
) {
  const wave = 1 - (1 - clamp(time / 1.25)) ** 2.6;
  const radius = 0.04 + wave * (aspect * 0.62 + 0.7);
  const ringLevel = ease(time / 0.08) * (1 - ease((time - 0.3) / 1));
  const ringWidth = 0.05 + wave * 0.24;
  const fill = ease(time / 0.28) * (1 - ease((time - 1.3) / 1.6));
  const drained = -0.5 + ease((time - 0.6) / 2.1) * 1.4;
  let at = 0;
  for (let row = 0; row < height; row += 1) {
    const y = (row + 0.5) / height;
    for (let column = 0; column < width; column += 1, at += 4) {
      const x = ((column + 0.5) / width - 0.5) * aspect;
      flow(x, y, time);
      const swell = spot[2]!;
      const distance = Math.hypot(x, (y - 0.88) * 0.95) + 0.07 * swell;
      const off = (distance - radius) / ringWidth;
      const ring = Math.exp(-off * off) * ringLevel;
      const alpha =
        ring * 0.85 +
        fill *
          0.82 *
          ease((radius - distance) / 0.6 + 0.2) *
          ease((y - drained + 0.13 * swell) / 0.75);
      if (alpha < 0.004) pixels[at + 3] = 0;
      else dye(pixels, at, colors, time, alpha, ring * ring * 0.5);
    }
  }
}
