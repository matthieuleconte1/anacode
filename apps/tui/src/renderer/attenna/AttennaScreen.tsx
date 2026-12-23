import { useState, type ReactNode } from "react";
import { DriftText } from "../../ui/motion.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { inlineTerminalText } from "../../ui/textLayout.ts";
import { useUi } from "../../ui/context.tsx";
import { attennaLight } from "../../ui/theme.ts";
import { useThemeControl } from "../ThemeRoot.tsx";
import { Aurora } from "./Aurora.tsx";
import { QuietButton } from "./AnswerParts.tsx";
import { t } from "../../ui/language.ts";

/** The bar and the empty row that keeps the conversation off it. */
export const ATTENNA_HEADER_HEIGHT = 2;

/** The name, the few things that can be done from anywhere, and the light behind them. */
export function AttennaScreen({
  width,
  height,
  title,
  asked,
  waiting,
  onNew,
  onChats,
  onSwitch,
  children,
}: {
  readonly width: number;
  readonly height: number;
  /** The open conversation, or null on the first screen. */
  readonly title: string | null;
  /** How many chats were started here. The light answers each one's first message. */
  readonly asked: number;
  /** Whether the last of them has no reply yet. */
  readonly waiting: boolean;
  readonly onNew: () => void;
  readonly onChats: () => void;
  readonly onSwitch: () => void;
  readonly children: ReactNode;
}) {
  const { capabilities } = useUi();
  const { light, lightPlays } = useThemeControl();
  const [seen, setSeen] = useState({ asked, lightPlays });
  if (seen.asked !== asked) setSeen({ asked, lightPlays });
  const sample = lightPlays !== seen.lightPlays;
  const wide = width >= 60;
  return (
    <Stack width={width} height={height} flexDirection="column" overflow="hidden">
      <Aurora
        key={`${asked} ${lightPlays}`}
        width={width}
        height={height}
        moment={asked === 0 && !sample ? "open" : "ask"}
        waiting={waiting}
        light={light}
        sample={sample}
      />
      <Stack
        id="attenna-header"
        height={ATTENNA_HEADER_HEIGHT}
        width="100%"
        flexShrink={0}
        flexDirection="row"
        paddingX={wide ? 2 : 0}
      >
        <Text height={1} strong tone="accent" flexShrink={0} wrapMode="none" selectable={false}>
          {capabilities.unicode ? "✦ Attenna" : "Attenna"}
        </Text>
        <Text height={1} flexGrow={1} flexShrink={1} minWidth={0} wrapMode="none" truncate>
          {title === null ? "" : `   ${inlineTerminalText(title)}`}
        </Text>
        {title === null ? null : (
          <QuietButton id="attenna-new" label={t("New chat")} onPress={onNew} />
        )}
        <QuietButton id="attenna-chats" label={t("Chats")} onPress={onChats} />
        {wide ? <QuietButton id="attenna-switch" label="Anacode" onPress={onSwitch} /> : null}
      </Stack>
      {children}
    </Stack>
  );
}

/** What the agent is doing, in the colors of the light for as long as it works. */
export function AttennaWorking({ action }: { readonly action: string }) {
  const { capabilities, theme } = useUi();
  return (
    <DriftText
      id="conversation-working"
      stops={attennaLight(theme)}
      height={1}
      flexShrink={0}
      strong
    >
      {capabilities.unicode ? `✦ ${action}…` : `* ${action}...`}
    </DriftText>
  );
}
