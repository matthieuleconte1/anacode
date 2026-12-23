import type { BoxProps as OpenTuiBoxProps, TextProps as OpenTuiTextProps } from "@opentui/react";
import { TextAttributes } from "@opentui/core";
import { createContext, useContext } from "react";
import { useThemeColor, useUi } from "./context.tsx";
import type { ThemeToken } from "./theme.ts";

export interface StackProps extends OpenTuiBoxProps {}

/**
 * OpenTUI ignores a layout prop that is no longer passed, so an element React reuses for another
 * screen would keep the old value. Stating the neutral one clears it.
 */
const NO_GAP = { gap: 0 };
const NO_SPACING = { gap: 0, paddingX: 0, paddingY: 0 };

export function Stack(props: StackProps) {
  return <box {...(props.padding === undefined ? NO_SPACING : NO_GAP)} {...props} />;
}

/** Set under an accent-colored row, where every other tone would be unreadable. */
export const OnAccent = createContext(false);

export interface TextProps extends OpenTuiTextProps {
  readonly tone?: ThemeToken;
  readonly strong?: boolean;
  readonly dim?: boolean;
}

const ASCII_PUNCTUATION: ReadonlyArray<readonly [string, string]> = [
  ["·", "-"],
  ["…", "..."],
  ["—", "-"],
  ["–", "-"],
  ["›", ">"],
  ["★", "*"],
  ["↕", "^v"],
  ["▼", "v"],
  ["•", "*"],
  ["●", "*"],
  ["┃", "|"],
  ["△", "!"],
  ["⇆", "<>"],
  ["↑", "^"],
  ["↓", "v"],
];

/** Interface copy uses a little punctuation beyond ASCII, so terminals without it get plain text. */
export function asciiPunctuation(text: string) {
  return ASCII_PUNCTUATION.reduce((result, [from, to]) => result.replaceAll(from, to), text);
}

export function Text({
  tone = "text",
  strong = false,
  dim = false,
  attributes,
  children,
  ...props
}: TextProps) {
  const { capabilities } = useUi();
  const onAccent = useContext(OnAccent);
  const color = useThemeColor(onAccent ? "selectedText" : tone);
  const asciiChild = (child: unknown) =>
    typeof child === "string" ? asciiPunctuation(child) : child;
  const content = capabilities.unicode
    ? children
    : Array.isArray(children)
      ? (children.map(asciiChild) as typeof children)
      : (asciiChild(children) as typeof children);
  return (
    <text
      {...(color ? { fg: color } : {})}
      {...props}
      attributes={
        (attributes ?? 0) | (strong ? TextAttributes.BOLD : 0) | (dim ? TextAttributes.DIM : 0)
      }
    >
      {content}
    </text>
  );
}
