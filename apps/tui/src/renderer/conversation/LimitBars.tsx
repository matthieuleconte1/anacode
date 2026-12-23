import type { ServerProvider } from "@t3tools/contracts";
import { planUsageWindows, remainingPercent, sortUsageWindows } from "@t3tools/shared/usageLimits";
import { useState } from "react";
import { driverColor } from "../../features/usage/usageView.ts";
import { Meter } from "../../ui/Meter.tsx";
import { useThemeColor, useUi } from "../../ui/context.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { inlineTerminalText, truncateEnd } from "../../ui/textLayout.ts";
import { t } from "../../ui/language.ts";

const BAR_WIDTH = 13;
const LABEL_WIDTH = 14;
const SHOWN = 3;

/** What this thread's account has left, in short. A click shows every account. */
export function LimitBars({
  provider,
  onPress,
}: {
  readonly provider: ServerProvider | undefined;
  readonly onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { theme, capabilities } = useUi();
  const { unicode } = capabilities;
  const hover = useThemeColor("hover");
  const windows = sortUsageWindows(
    provider?.driver,
    planUsageWindows(provider?.driver, provider?.usageLimits?.windows ?? []),
  ).slice(0, SHOWN);
  if (!provider || windows.length === 0) return null;
  return (
    <Stack
      id="session-limits"
      flexDirection="column"
      flexShrink={0}
      {...(hovered && hover ? { backgroundColor: hover } : {})}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        onPress();
      }}
    >
      <Stack height={1} flexDirection="row" flexShrink={0}>
        <Text strong tone="accent" height={1} flexGrow={1} selectable={false}>
          {t("Limits")}
        </Text>
        <Text tone="muted" height={1} flexShrink={0} selectable={false}>
          {unicode ? "›" : ">"}
        </Text>
      </Stack>
      {windows.map((window) => {
        const left = remainingPercent(window);
        const color = left <= 10 ? theme.danger : (driverColor(provider.driver) ?? theme.text);
        return (
          <Text key={window.id} height={1} tone="muted" wrapMode="none" selectable={false}>
            {truncateEnd(inlineTerminalText(window.label), LABEL_WIDTH - 1, unicode).padEnd(
              LABEL_WIDTH,
            )}
            <Meter share={left / 100} width={BAR_WIDTH} color={color} />
            {t`${left}% left`.padStart(11)}
          </Text>
        );
      })}
    </Stack>
  );
}
