import type { ReactNode } from "react";
import { useThemeColor, useUi } from "./context.tsx";
import { OnAccent, Stack, Text, type StackProps } from "./primitives.tsx";
import { inlineTerminalText } from "./textLayout.ts";
import type { ThemeToken } from "./theme.ts";

/** How a selected row looks: filled while its list has focus, raised when it does not. */
export function useRowSelection(selected: boolean, active = true) {
  const { capabilities } = useUi();
  const accent = useThemeColor("accent");
  const resting = useThemeColor("selection");
  const background = selected ? (active ? accent : resting) : undefined;
  return {
    onAccent: selected && active && capabilities.color,
    fill: background ? { backgroundColor: background } : {},
    /** Without color the marker is what shows the selection. */
    marker: selected && !capabilities.color ? ">" : " ",
  };
}

/** The background of a selectable row of any height, and readable text on top of it. */
export function RowSurface({
  selected,
  active = true,
  children,
  ...props
}: Omit<StackProps, "backgroundColor"> & {
  readonly selected: boolean;
  readonly active?: boolean;
}) {
  const { onAccent, fill } = useRowSelection(selected, active);
  return (
    <OnAccent.Provider value={onAccent}>
      <Stack flexShrink={0} {...props} {...fill}>
        {children}
      </Stack>
    </OnAccent.Provider>
  );
}

export function SelectionRow({
  label,
  detail,
  selected,
  active = true,
  current = false,
  tone,
  trailing,
}: {
  readonly label: string;
  /** Quieter text after the label. */
  readonly detail?: string;
  readonly selected: boolean;
  readonly active?: boolean;
  /** The choice in effect, whether or not the cursor is on it. */
  readonly current?: boolean;
  readonly tone?: ThemeToken;
  readonly trailing?: ReactNode;
}) {
  const { marker } = useRowSelection(selected, active);
  return (
    <RowSurface selected={selected} active={active} height={1} width="100%" flexDirection="row">
      <Text
        height={1}
        flexShrink={detail ? 0 : 1}
        {...(detail ? {} : { flexGrow: 1, flexBasis: 0, minWidth: 0 })}
        maxWidth="100%"
        wrapMode="none"
        truncate
        tone={tone ?? (current ? "accent" : "text")}
        strong={selected && active}
      >
        {`${current ? "●" : marker} ${inlineTerminalText(label)}`}
      </Text>
      {detail ? (
        <Text
          height={1}
          flexGrow={1}
          flexShrink={1}
          flexBasis={0}
          minWidth={0}
          wrapMode="none"
          truncate
          tone="muted"
        >
          {`  ${inlineTerminalText(detail)}`}
        </Text>
      ) : null}
      {trailing}
    </RowSurface>
  );
}
