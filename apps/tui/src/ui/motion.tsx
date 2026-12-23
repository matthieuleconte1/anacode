import stringWidth from "string-width";
import { brighten, gradientAt, mix } from "./color.ts";
import { useUi } from "./context.tsx";
import {
  coast,
  SCANNER_WIDTH,
  scannerCells,
  smootherstep,
  sweepIntensity,
} from "./motionCurves.ts";
import { asciiPunctuation, Text, type TextProps } from "./primitives.tsx";
import type { ThemeToken } from "./theme.ts";
import { useMotion } from "./ThreadActivityIndicator.tsx";

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const FADE_MS = 160;
const FADE_FEATHER = 8;
const SHIMMER_MS = 1_200;
/** A whole trip through the colors and back, and the share of it one column is behind the last. */
const DRIFT_MS = 6_000;
const DRIFT_COLUMN = 0.018;
/** How long the moving block stays on a cell. */
const SCANNER_STEP_MS = 40;

/** The moving block opencode shows beside "esc interrupt" while an agent works. */
export function Scanner({
  tone,
  surface = "background",
  id,
}: {
  readonly tone: ThemeToken;
  readonly surface?: ThemeToken;
  readonly id?: string;
}) {
  const { capabilities, theme } = useUi();
  const elapsed = useMotion(undefined, capabilities.unicode && capabilities.color);
  const props = {
    ...(id ? { id } : {}),
    height: 1,
    flexShrink: 0,
    wrapMode: "none",
    selectable: false,
  } as const;
  if (elapsed === null)
    return (
      <Text {...props} tone="muted">
        {capabilities.unicode ? "[⋯]" : "[...]"}
      </Text>
    );
  const color = theme[tone];
  return (
    <Text {...props} width={SCANNER_WIDTH}>
      {scannerCells(Math.floor(elapsed / SCANNER_STEP_MS)).map((cell, index) => (
        <span
          key={index}
          fg={mix(theme[surface], cell.glow ? brighten(color, 1.15) : color, cell.opacity)}
        >
          {cell.lit ? "■" : "⬝"}
        </span>
      ))}
    </Text>
  );
}

interface SweptTextProps extends Omit<TextProps, "children" | "tone"> {
  readonly children: string;
  readonly tone?: ThemeToken;
}

/** Colors a line of text cell by cell. Neighbors that end up the same color share one span. */
function SweptText({
  children,
  color,
  ...props
}: Omit<SweptTextProps, "tone"> & { readonly color: (column: number) => string }) {
  const { capabilities } = useUi();
  const runs: { color: string; text: string }[] = [];
  let column = 0;
  for (const { segment } of graphemes.segment(
    capabilities.unicode ? children : asciiPunctuation(children),
  )) {
    const next = color(column);
    const last = runs.at(-1);
    if (last?.color === next) last.text += segment;
    else runs.push({ color: next, text: segment });
    column += stringWidth(segment);
  }
  return (
    <Text {...props}>
      {runs.map((run, index) => (
        <span key={index} fg={run.color}>
          {run.text}
        </span>
      ))}
    </Text>
  );
}

/** A light that crosses the text again and again, for something that is still being worked out. */
export function ShimmerText({
  children,
  tone = "muted",
  shimmer = "text",
  live = true,
  ...props
}: SweptTextProps & { readonly shimmer?: ThemeToken; readonly live?: boolean }) {
  const { capabilities, theme } = useUi();
  const elapsed = useMotion(undefined, live && capabilities.color);
  if (elapsed === null)
    return (
      <Text {...props} tone={tone}>
        {children}
      </Text>
    );
  const front = -4 + coast((elapsed % SHIMMER_MS) / SHIMMER_MS) * (stringWidth(children) + 22);
  return (
    <SweptText
      {...props}
      color={(column) =>
        mix(theme[tone], theme[shimmer], Math.round(sweepIntensity(column, front, 4, 18) * 16) / 16)
      }
    >
      {children}
    </SweptText>
  );
}

/** Text whose color drifts through `stops` and back, from the last one, for as long as it shows. */
export function DriftText({
  children,
  stops,
  tone = "accent",
  ...props
}: SweptTextProps & { readonly stops: readonly string[] }) {
  const { capabilities, theme } = useUi();
  const elapsed = useMotion(undefined, capabilities.color);
  if (elapsed === null)
    return (
      <Text {...props} tone={tone}>
        {children}
      </Text>
    );
  return (
    <SweptText
      {...props}
      color={(column) => {
        const trip = (elapsed / DRIFT_MS + 1 - column * DRIFT_COLUMN) % 1;
        // A little of the text's own color keeps the deep blues easy to read.
        return mix(gradientAt(stops, Math.abs(1 - 2 * trip)), theme.text, 0.18);
      }}
    >
      {children}
    </SweptText>
  );
}

/** Wipes a line in from the left once, when it first appears. */
export function FadeInText({
  children,
  tone = "text",
  surface = "background",
  animate = true,
  ...props
}: SweptTextProps & { readonly surface?: ThemeToken; readonly animate?: boolean }) {
  const { capabilities, theme } = useUi();
  const elapsed = useMotion(FADE_MS, animate && capabilities.color);
  if (elapsed === null)
    return (
      <Text {...props} tone={tone}>
        {children}
      </Text>
    );
  const front =
    -FADE_FEATHER + coast(elapsed / FADE_MS) * (stringWidth(children) + FADE_FEATHER * 2);
  return (
    <SweptText
      {...props}
      color={(column) =>
        mix(theme[surface], theme[tone], smootherstep((front - column) / FADE_FEATHER))
      }
    >
      {children}
    </SweptText>
  );
}

/** `from` settling into `to` once, as when a pressed control flashes. */
export function useColorFade(from: string, to: string, durationMs: number) {
  const { capabilities } = useUi();
  const elapsed = useMotion(durationMs, capabilities.color);
  return elapsed === null ? to : mix(from, to, smootherstep(elapsed / durationMs));
}
