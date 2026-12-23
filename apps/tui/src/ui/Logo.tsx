import { useUi } from "./context.tsx";
import { ATTENNA_LOGO, LOGO_LEFT, LOGO_RIGHT, logoRuns } from "./logoLines.ts";
import { Stack, Text } from "./primitives.tsx";
import type { ThemeToken } from "./theme.ts";

function Letters({
  line,
  tone,
  strong = false,
}: {
  readonly line: string;
  readonly tone: ThemeToken;
  readonly strong?: boolean;
}) {
  const { theme } = useUi();
  return (
    <Text height={1} flexShrink={0} wrapMode="none" selectable={false} tone={tone} strong={strong}>
      {logoRuns(line, theme[tone], theme.background).map(({ text, ...colors }, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- A run has no identity but its place.
        <span key={index} {...colors}>
          {text}
        </span>
      ))}
    </Text>
  );
}

export function Logo() {
  const { capabilities } = useUi();
  if (!capabilities.unicode || !capabilities.color)
    return (
      <Text strong height={1} selectable={false}>
        Anacode
      </Text>
    );
  return (
    <Stack id="logo" flexDirection="column" flexShrink={0}>
      {LOGO_LEFT.map((line, index) => (
        <Stack key={LOGO_RIGHT[index]!} height={1} flexDirection="row" gap={1}>
          <Letters line={line} tone="muted" />
          <Letters line={LOGO_RIGHT[index]!} tone="text" strong />
        </Stack>
      ))}
    </Stack>
  );
}

export function AttennaLogo() {
  return (
    <Stack id="attenna-logo" flexDirection="column" flexShrink={0}>
      {ATTENNA_LOGO.map((line) => (
        <Letters key={line} line={line} tone="accent" />
      ))}
    </Stack>
  );
}
