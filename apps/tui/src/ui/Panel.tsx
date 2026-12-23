import type { BorderCharacters } from "@opentui/core";
import type { BoxProps } from "@opentui/react";

import { useThemeColor, useUi } from "./context.tsx";
import { asciiPunctuation, Text } from "./primitives.tsx";
import { calculatePanelLayout } from "./layout.ts";
import type { ThemeToken } from "./theme.ts";

export const asciiBorderCharacters: BorderCharacters = Object.freeze({
  bottomLeft: "+",
  bottomRight: "+",
  bottomT: "+",
  cross: "+",
  horizontal: "-",
  leftT: "+",
  rightT: "+",
  topLeft: "+",
  topRight: "+",
  topT: "+",
  vertical: "|",
});

/** A heavy line down one side, the way opencode marks prompts and messages. */
export const barBorderCharacters: BorderCharacters = Object.freeze({
  bottomLeft: "",
  bottomRight: "",
  bottomT: "",
  cross: "",
  horizontal: " ",
  leftT: "",
  rightT: "",
  topLeft: "",
  topRight: "",
  topT: "",
  vertical: "┃",
});

type OwnedPanelProps =
  | "backgroundColor"
  | "border"
  | "borderColor"
  | "children"
  | "customBorderChars"
  | "focusedBorderColor"
  | "paddingX"
  | "titleColor";

export interface PanelProps extends Omit<BoxProps, OwnedPanelProps> {
  readonly bordered?: boolean;
  readonly borderTone?: ThemeToken;
  /** What the panel is made of. Raised surfaces are lighter than the page behind them. */
  readonly surface?: "background" | "panel" | "element";
  /** Draws a heavy line in this tone down the left edge. */
  readonly bar?: ThemeToken;
  /** Shown at the end of the title row, such as the key that closes the panel. */
  readonly titleHint?: string;
  readonly children?: BoxProps["children"];
  readonly paddingX?: number;
  readonly paddingTop?: number;
}

function panelTitle(title: string, markFocus: boolean, unicode: boolean) {
  const text = unicode ? title : asciiPunctuation(title);
  return markFocus ? `${text} *` : text;
}

/**
 * A titled area. With color it is a borderless surface that keeps the space a border would take, so
 * its content sits in the same cells as in a terminal without color, where the border is drawn.
 */
export function Panel({
  bordered = true,
  borderTone = "border",
  surface = "panel",
  bar,
  titleHint,
  children,
  paddingX = 1,
  paddingTop = 0,
  width,
  title,
  ...props
}: PanelProps) {
  const { capabilities } = useUi();
  const borderColor = useThemeColor(borderTone);
  const barColor = useThemeColor(bar ?? "border");
  const backgroundColor = useThemeColor(surface);
  const resolvedPadding =
    typeof width === "number"
      ? calculatePanelLayout({ bordered, paddingX, width }).paddingX
      : Math.max(0, Math.floor(paddingX));
  const flat = capabilities.color && bordered;

  if (!flat)
    return (
      <box
        {...props}
        {...(title === undefined
          ? {}
          : {
              title: panelTitle(title, borderTone === "borderFocused", capabilities.unicode),
            })}
        border={bordered}
        paddingX={resolvedPadding}
        paddingTop={paddingTop}
        {...(backgroundColor ? { backgroundColor } : {})}
        {...(borderColor ? { borderColor } : {})}
        {...(bordered && !capabilities.unicode ? { customBorderChars: asciiBorderCharacters } : {})}
        {...(width === undefined ? {} : { width })}
      >
        {children}
      </box>
    );
  const edge = typeof width === "number" && width < 2 ? 0 : 1;
  const hasBar = bar !== undefined && capabilities.unicode;
  return (
    <box
      {...props}
      {...(hasBar
        ? {
            border: ["left"] as const,
            customBorderChars: barBorderCharacters,
            ...(barColor ? { borderColor: barColor } : {}),
          }
        : {})}
      paddingLeft={resolvedPadding + (hasBar ? 0 : edge)}
      paddingRight={resolvedPadding + edge}
      paddingTop={paddingTop + 1}
      paddingBottom={1}
      {...(backgroundColor ? { backgroundColor } : {})}
      {...(width === undefined ? {} : { width })}
    >
      {title === undefined ? null : (
        <Text
          position="absolute"
          top={0}
          left={resolvedPadding + (hasBar ? 0 : edge)}
          right={resolvedPadding + edge + (titleHint ? titleHint.length + 1 : 0)}
          height={1}
          wrapMode="none"
          truncate
          strong
          tone={
            borderTone === "borderFocused" ? "text" : borderTone === "border" ? "muted" : borderTone
          }
        >
          {title}
        </Text>
      )}
      {titleHint ? (
        <Text
          position="absolute"
          top={0}
          right={resolvedPadding + edge}
          height={1}
          wrapMode="none"
          tone="muted"
        >
          {titleHint}
        </Text>
      ) : null}
      {children}
    </box>
  );
}
