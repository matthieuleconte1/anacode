import { useState } from "react";
import { useUi } from "../../ui/context.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { t } from "../../ui/language.ts";

/**
 * Shown while the reader is somewhere above the end. It takes the reserved row under the transcript,
 * or floats over the last line when that row is in use.
 */
export function ScrollToEnd({
  width,
  onPress,
}: {
  readonly width: number;
  readonly onPress: () => void;
}) {
  const { theme, capabilities } = useUi();
  const [hovered, setHovered] = useState(false);
  const label = t`  ${capabilities.unicode ? "↓" : "v"} Scroll to end  `;
  return (
    <Stack
      id="scroll-to-end"
      position="absolute"
      bottom={0}
      left={Math.max(0, Math.floor((width - label.length) / 2))}
      width={label.length}
      height={1}
      zIndex={5}
      {...(capabilities.color ? { backgroundColor: hovered ? theme.accent : theme.selection } : {})}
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
        tone={hovered ? "selectedText" : "text"}
        strong
      >
        {label}
      </Text>
    </Stack>
  );
}
