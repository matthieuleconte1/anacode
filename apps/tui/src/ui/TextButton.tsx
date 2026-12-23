import { useState } from "react";
import { useUi } from "./context.tsx";
import { Stack, Text } from "./primitives.tsx";

/** A small filled label that acts on a click, for places without keyboard focus. */
export function TextButton({
  id,
  label,
  onPress,
}: {
  readonly id: string;
  readonly label: string;
  readonly onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { theme, capabilities } = useUi();
  return (
    <Stack
      id={id}
      height={1}
      width={label.length + 2}
      flexShrink={0}
      paddingX={1}
      {...(capabilities.color ? { backgroundColor: hovered ? theme.accent : theme.element } : {})}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        onPress();
      }}
    >
      <Text
        height={1}
        wrapMode="none"
        selectable={false}
        tone={hovered && capabilities.color ? "selectedText" : "text"}
      >
        {label}
      </Text>
    </Stack>
  );
}
