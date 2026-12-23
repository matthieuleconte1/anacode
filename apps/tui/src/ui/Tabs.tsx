import { Text } from "./primitives.tsx";
import { useThemeColor, useUi } from "./context.tsx";

/** A one-row tab strip. Without color, brackets mark the current tab. */
export function Tabs<Id extends string>({
  id,
  tabs,
  selected,
  onPress,
}: {
  readonly id: string;
  readonly tabs: ReadonlyArray<{ readonly id: Id; readonly label: string }>;
  readonly selected: Id;
  /** Pressing the strip advances it, the same as the keyboard shortcut. */
  readonly onPress?: () => void;
}) {
  const { capabilities } = useUi();
  const current = useThemeColor("accent");
  return (
    <Text
      id={id}
      height={1}
      flexShrink={0}
      tone="muted"
      wrapMode="none"
      truncate
      onMouseDown={(event) => {
        if (event.button !== 0 || !onPress) return;
        event.preventDefault();
        event.stopPropagation();
        onPress();
      }}
    >
      {tabs.flatMap((tab, index) => [
        index ? (capabilities.color ? "  " : " ") : "",
        tab.id === selected ? (
          <strong key={tab.id} {...(current ? { fg: current } : {})}>
            {capabilities.color ? tab.label : `[${tab.label}]`}
          </strong>
        ) : (
          tab.label
        ),
      ])}
    </Text>
  );
}
