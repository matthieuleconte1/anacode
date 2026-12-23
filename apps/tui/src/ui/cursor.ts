import type { CursorStyleOptions } from "@opentui/core";

/** The shapes a terminal can draw the text cursor in. */
export const CURSORS = [
  { id: "block", label: "Block", style: { style: "block", blinking: false } },
  { id: "line", label: "Line", style: { style: "line", blinking: false } },
  { id: "underline", label: "Underline", style: { style: "underline", blinking: false } },
  { id: "block-blink", label: "Blinking block", style: { style: "block", blinking: true } },
  { id: "line-blink", label: "Blinking line", style: { style: "line", blinking: true } },
  {
    id: "underline-blink",
    label: "Blinking underline",
    style: { style: "underline", blinking: true },
  },
] as const satisfies readonly {
  readonly id: string;
  readonly label: string;
  readonly style: CursorStyleOptions;
}[];

export type CursorChoice = (typeof CURSORS)[number];
export const DEFAULT_CURSOR: CursorChoice = CURSORS[0];

export const cursorChoice = (id: string | undefined): CursorChoice =>
  CURSORS.find((choice) => choice.id === id) ?? DEFAULT_CURSOR;
