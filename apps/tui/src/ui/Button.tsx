import { useState } from "react";
import type { MouseEvent } from "@opentui/core";
import { useThemeColor, useUi } from "./context.tsx";
import { OnAccent, Stack, Text, type StackProps } from "./primitives.tsx";
import type { ThemeToken } from "./theme.ts";

export interface ButtonProps extends Omit<StackProps, "children" | "onMouseDown" | "id"> {
  readonly id: string;
  readonly label: string;
  /** Keyboard focus, shown as a filled button. */
  readonly focused?: boolean;
  readonly disabled?: boolean;
  /** Set when this button is the current choice in a group. */
  readonly selected?: boolean;
  readonly tone?: ThemeToken;
  readonly onPress?: () => void;
}

/** Brackets say "button" where color cannot. With color they become the button's own margins. */
export const buttonLabel = (label: string, color: boolean) =>
  color ? label.replace(/^\[(?=[ +/<]).*[^x ].*\]$/u, (text) => ` ${text.slice(1, -1)} `) : label;

/** Marks which of a few buttons is the choice in effect. */
export const choiceMark = (chosen: boolean, unicode: boolean) =>
  unicode ? (chosen ? "●" : "○") : chosen ? "[x]" : "[ ]";

/** A one-row clickable label with hover and press feedback. The whole cell is the target. */
export function Button({
  id,
  label,
  focused = false,
  disabled = false,
  selected = false,
  tone,
  onPress,
  ...props
}: ButtonProps) {
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const { capabilities } = useUi();
  const accent = useThemeColor("accent");
  const hover = useThemeColor("hover");
  const background = focused ? accent : (hovered || pressed) && !disabled ? hover : undefined;
  const press = (event: MouseEvent) => {
    if (event.button !== 0 || disabled) return;
    event.preventDefault();
    event.stopPropagation();
    setPressed(true);
    onPress?.();
  };
  return (
    <Stack
      id={id}
      height={1}
      flexShrink={0}
      {...props}
      {...(background ? { backgroundColor: background } : {})}
      onMouseDown={press}
      onMouseUp={() => setPressed(false)}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => {
        setHovered(false);
        setPressed(false);
      }}
    >
      <OnAccent.Provider value={focused && capabilities.color}>
        <Text
          height={1}
          selectable={false}
          wrapMode="none"
          truncate
          strong={focused || selected}
          tone={disabled ? "muted" : (tone ?? (focused || selected ? "accent" : "muted"))}
        >
          {buttonLabel(label, capabilities.color)}
        </Text>
      </OnAccent.Provider>
    </Stack>
  );
}
