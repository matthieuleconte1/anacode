import { RGBA, type BoxRenderable, type CliRenderer, type OptimizedBuffer } from "@opentui/core";
import { useRenderer } from "@opentui/react";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { deflateSync } from "node:zlib";
import { useEffect, useMemo, useRef, useState } from "react";
import { FRAME_MS, onBeat } from "../../ui/activityClock.ts";
import { useUi } from "../../ui/context.tsx";
import { attennaLight } from "../../ui/theme.ts";
import {
  nextLight,
  OPEN_SECONDS,
  paintOpening,
  paintWaiting,
  RELEASE_SECONDS,
  type LightChoice,
  type LightMoment,
} from "./light.ts";
import { lightColors } from "./lightTools.ts";

/** The terminal enlarges the picture and blurs it, so it can stay small. */
const PIXELS_PER_DETAIL = 8_500;
const OPENING_DETAIL = 4;
/** How long a light plays when it was only chosen, not woken by a message. */
const SAMPLE_SECONDS = 3.2;
/** Kitty draws a picture this low under the colors of the cells, not only under their text. */
const UNDER_CELLS = -1_500_000_000;
/** Terminals answer what they can draw a moment after the start. */
const ANSWER_MS = 250;
const LONG_WAIT_SECONDS = 20;
const VEIL = ["░", "▒", "▓"] as const;
const CLEAR = RGBA.fromInts(0, 0, 0, 0);

/** Writes in turn with the renderer, which draws from its own thread. */
const write = (renderer: CliRenderer, text: string) =>
  (renderer as unknown as { writeOut: (text: string) => unknown }).writeOut(text);

function drawsPictures({ capabilities }: CliRenderer) {
  const protocol = capabilities?.image_protocol ?? "auto";
  if (protocol !== "auto") return protocol === "kitty";
  return capabilities?.kitty_graphics === true && capabilities.multiplexer !== "tmux";
}

/** One frame in Kitty's graphics protocol, replacing the last one at once. */
function kittyFrame(
  id: number,
  pixels: Uint8Array,
  size: { readonly width: number; readonly height: number },
  cells: { readonly width: number; readonly height: number },
) {
  const data = deflateSync(pixels, { level: 1 }).toString("base64");
  let text = "\x1b[?2026h\x1b7\x1b[1;1H";
  for (let at = 0; at < data.length; at += 4_096) {
    const more = at + 4_096 < data.length ? 1 : 0;
    const head =
      at === 0
        ? `a=T,f=32,o=z,i=${id},p=1,s=${size.width},v=${size.height},c=${cells.width},r=${cells.height},C=1,z=${UNDER_CELLS},q=2,m=${more}`
        : `m=${more},q=2`;
    text += `\x1b_G${head};${data.slice(at, at + 4_096)}\x1b\\`;
  }
  return `${text}\x1b8\x1b[?2026l`;
}
const kittyClear = (id: number) => `\x1b_Ga=d,d=I,i=${id},q=2\x1b\\`;

/** The same light in cells, for terminals without pictures. */
function drawCells(
  buffer: OptimizedBuffer,
  origin: { readonly x: number; readonly y: number },
  pixels: Uint8Array,
  size: { readonly width: number; readonly height: number },
  ground: readonly number[],
) {
  for (let row = 0; row < size.height; row += 1)
    for (let column = 0; column < size.width; column += 1) {
      const at = (row * size.width + column) * 4;
      const strength = (pixels[at + 3]! / 255) * 0.7;
      if (strength < 0.03) continue;
      // How many quarters of the cell hide what is behind the terminal.
      const cover = Math.min(4, 1 + Math.floor((strength - 0.03) / 0.06));
      const amount = Math.min(1, strength / (cover / 4));
      const shade = RGBA.fromInts(
        ...([0, 1, 2].map((channel) =>
          Math.round(ground[channel]! + (pixels[at + channel]! - ground[channel]!) * amount),
        ) as [number, number, number]),
      );
      const x = origin.x + column * 2;
      const y = origin.y + row;
      if (cover === 4) buffer.fillRect(x, y, 2, 1, shade);
      else buffer.drawText(VEIL[cover - 1]!.repeat(2), x, y, shade, CLEAR);
    }
}

/**
 * The light behind Attenna. It is a real picture under the text where the terminal can draw one, as
 * Ghostty and kitty can, and colored cells elsewhere. It runs outside React, which only hears about
 * the end.
 */
export function Aurora({
  width,
  height,
  moment,
  waiting,
  light,
  sample,
}: {
  readonly width: number;
  readonly height: number;
  readonly moment: LightMoment;
  /** Whether the reply is still to come. The light stays until then. */
  readonly waiting: boolean;
  readonly light: LightChoice;
  /** Shows the light for a moment, with no reply to wait for. */
  readonly sample: boolean;
}) {
  const { capabilities } = useUi();
  const [finished, setFinished] = useState(false);
  if (finished || !capabilities.color || !capabilities.unicode || capabilities.animation === false)
    return null;
  return (
    <MovingLight
      width={width}
      height={height}
      moment={moment}
      waiting={waiting}
      light={light}
      sample={sample}
      onEnd={() => setFinished(true)}
    />
  );
}

function MovingLight({
  width,
  height,
  moment,
  waiting,
  light,
  sample,
  onEnd,
}: Parameters<typeof Aurora>[0] & { readonly onEnd: () => void }) {
  const renderer = useRenderer();
  const { theme } = useUi();
  const ground = useMemo(
    () => [1, 3, 5].map((at) => Number.parseInt(theme.background.slice(at, at + 2), 16)),
    [theme],
  );
  const [chosen] = useState(() => (moment === "ask" ? nextLight(light) : null));
  const now = { width, height, moment, waiting, sample, onEnd, colors: useLightColors() };
  const latest = useRef(now);
  useEffect(() => {
    latest.current = now;
  });
  const cells = useRef<{ pixels: Uint8Array; width: number; height: number } | null>(null);
  useEffect(() => {
    const id = 1 + Math.floor(Math.random() * 0x7fff_fffe);
    const mounted = performance.now();
    let started: number | null = null;
    let released: number | null = null;
    let pixels = new Uint8Array(0);
    let pictured = false;
    let ticks = 0;
    const tick = () => {
      const { width: columns, height: rows, ...state } = latest.current;
      const at = performance.now();
      const pictures = drawsPictures(renderer);
      if (started === null && !pictures && at - mounted < ANSWER_MS) return;
      started ??= at;
      const time = (at - started) / 1_000;
      if (state.sample ? time > SAMPLE_SECONDS : !state.waiting) released ??= at;
      // A long wait gets half the frames. The light is slow by then, so it still flows.
      ticks += 1;
      if (time > LONG_WAIT_SECONDS && released === null && ticks % 2 === 1) return;
      const leaving = released === null ? null : (at - released) / 1_000;
      if (chosen ? (leaving ?? 0) >= RELEASE_SECONDS : time >= OPEN_SECONDS) {
        state.onEnd();
        return;
      }
      const aspect = columns / (rows * 2);
      const detail = chosen?.detail ?? OPENING_DETAIL;
      const tall = Math.min(
        rows * detail,
        Math.floor(Math.sqrt((PIXELS_PER_DETAIL * detail) / aspect)),
      );
      const size = pictures
        ? { width: Math.max(1, Math.round(tall * aspect)), height: Math.max(1, tall) }
        : { width: Math.floor(columns / 2), height: rows };
      const bytes = size.width * size.height * 4;
      if (pixels.length !== bytes) pixels = new Uint8Array(bytes);
      const canvas = { ...size, aspect };
      if (chosen)
        paintWaiting(chosen, pixels, canvas, state.colors, {
          time,
          gone: (leaving ?? 0) / RELEASE_SECONDS,
        });
      else paintOpening(pixels, canvas, state.colors, time);
      if (pictures) {
        cells.current = null;
        pictured = true;
        write(renderer, kittyFrame(id, pixels, size, { width: columns, height: rows }));
      } else {
        cells.current = { pixels, ...size };
        renderer.requestRender();
      }
    };
    // Every frame is a picture of some 80 KB, which a connection may not carry 60 times a second.
    const environment = HostProcess.Environment.defaultValue();
    const remote = Boolean(environment.SSH_CONNECTION || environment.SSH_TTY);
    const stop = onBeat(remote ? FRAME_MS * 2 : FRAME_MS, tick);
    return () => {
      stop();
      if (pictured && !renderer.isDestroyed) write(renderer, kittyClear(id));
    };
  }, [renderer, chosen]);
  return (
    <box
      position="absolute"
      top={0}
      left={0}
      width={width}
      height={height}
      renderBefore={function (this: BoxRenderable, buffer: OptimizedBuffer) {
        const frame = cells.current;
        if (frame && frame.width === Math.floor(width / 2) && frame.height === height)
          drawCells(buffer, { x: this.screenX, y: this.screenY }, frame.pixels, frame, ground);
      }}
    />
  );
}

function useLightColors() {
  const { theme } = useUi();
  return useMemo(() => lightColors(attennaLight(theme)), [theme]);
}
