import { mix } from "./color.ts";

/** opencode's lettering: `_` is shadow, `^` a block above shadow, `~` a block of shadow. */
export const LOGO_LEFT = [
  "              ",
  "▀▀▀█ █▀▀▄ ▀▀▀█",
  "█^^█ █__█ █^^█",
  "▀▀▀▀ ▀~~▀ ▀▀▀▀",
] as const;
export const LOGO_RIGHT = [
  "             ▄     ",
  "█▀▀▀ █▀▀█ █▀▀█ █▀▀█",
  "█___ █__█ █__█ █^^^",
  "▀▀▀▀ ▀▀▀▀ ▀▀▀▀ ▀▀▀▀",
] as const;
export const LOGO_HEIGHT = LOGO_LEFT.length;
export const LOGO_WIDTH = LOGO_LEFT[0].length + 1 + LOGO_RIGHT[0].length;

/** Attenna in the same lettering, with a capital that uses the fourth row. */
export const ATTENNA_LOGO = [
  "▄▀▀▀▄ ▄   ▄                      ",
  "█___█ █▀▀ █▀▀ █▀▀█ █▀▀▄ █▀▀▄ ▀▀▀█",
  "█▀▀▀█ █__ █__ █^^^ █__█ █__█ █^^█",
  "▀~~~▀ ▀▀▀ ▀▀▀ ▀▀▀▀ ▀~~▀ ▀~~▀ ▀▀▀▀",
] as const;

export interface LogoRun {
  readonly text: string;
  readonly fg: string;
  readonly bg?: string;
}

/** One row of lettering, with the shadows that `background` and `color` make. */
export function logoRuns(line: string, color: string, background: string): readonly LogoRun[] {
  const shadow = mix(background, color, 0.25);
  return (line.match(/_+|\^+|~+|[^_^~]+/gu) ?? []).map((run) => {
    const width = run.length;
    if (run[0] === "_") return { text: " ".repeat(width), fg: color, bg: shadow };
    if (run[0] === "^") return { text: "▀".repeat(width), fg: color, bg: shadow };
    if (run[0] === "~") return { text: "▀".repeat(width), fg: shadow };
    return { text: run, fg: color };
  });
}
