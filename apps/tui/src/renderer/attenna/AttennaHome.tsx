import { useState, type ReactNode } from "react";
import type { TuiThreadShell } from "../../connection/models.ts";
import { useUi } from "../../ui/context.tsx";
import { AttennaLogo } from "../../ui/Logo.tsx";
import { ATTENNA_LOGO } from "../../ui/logoLines.ts";
import { Stack, Text } from "../../ui/primitives.tsx";
import { inlineTerminalText, truncateEnd } from "../../ui/textLayout.ts";
import type { ThemeToken } from "../../ui/theme.ts";
import { AnimationGate } from "../../ui/ThreadActivityIndicator.tsx";
import { KeyHint } from "../conversation/FooterRow.tsx";
import { shortAge } from "../ResumePicker.tsx";
import { AttennaWorking } from "./AttennaScreen.tsx";
import { t } from "../../ui/language.ts";

/** What a first message could be. Choosing one writes its beginning, for the reader to finish. */
const IDEAS: ReadonlyArray<readonly [label: string, start: string]> = [
  ["Look something up", "Search the web and tell me "],
  ["Write something", "Help me write "],
  ["Make a document", "Make a PDF about "],
  ["Explain it simply", "Explain in simple words "],
];
const RECENT = 4;

const greeting = (hour: number) =>
  hour >= 5 && hour < 12
    ? "Good morning."
    : hour >= 12 && hour < 18
      ? "Good afternoon."
      : "Good evening.";

function Row({
  id,
  mark,
  tone = "muted",
  label,
  detail = "",
  width,
  onPress,
}: {
  readonly id: string;
  readonly mark?: string;
  readonly tone?: ThemeToken;
  readonly label: string;
  readonly detail?: string;
  readonly width: number;
  readonly onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { capabilities, theme } = useUi();
  return (
    <Stack
      id={id}
      height={1}
      width={width}
      flexShrink={0}
      flexDirection="row"
      paddingX={1}
      {...(capabilities.color ? { backgroundColor: hovered ? theme.element : "transparent" } : {})}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        onPress();
      }}
    >
      {mark === undefined ? null : (
        <Text height={1} width={3} flexShrink={0} tone={tone} selectable={false}>
          {mark}
        </Text>
      )}
      <Text height={1} flexGrow={1} flexShrink={1} minWidth={0} wrapMode="none" selectable={false}>
        {truncateEnd(
          label,
          Math.max(1, width - (mark === undefined ? 3 : 6) - detail.length),
          capabilities.unicode,
        )}
      </Text>
      <Text height={1} flexShrink={0} tone="muted" selectable={false}>
        {detail}
      </Text>
    </Stack>
  );
}

function ListTitle({ children }: { readonly children: string }) {
  return (
    <Stack height={1} flexShrink={0} paddingX={1}>
      <Text height={1} tone="muted" wrapMode="none" selectable={false}>
        {children}
      </Text>
    </Stack>
  );
}

/** Attenna's first screen: a hello, ideas, and the message box down in the light. */
export function AttennaHome({
  width,
  height,
  boxWidth,
  composer,
  composerHeight,
  starting,
  active,
  message,
  failed,
  empty,
  recent,
  onOpenThread,
  onSuggest,
}: {
  readonly width: number;
  readonly height: number;
  readonly boxWidth: number;
  readonly composer: ReactNode;
  readonly composerHeight: number;
  readonly starting: boolean;
  readonly active: boolean;
  readonly message: string | null;
  readonly failed: boolean;
  readonly empty: boolean;
  readonly recent: readonly TuiThreadShell[];
  readonly onOpenThread: (thread: TuiThreadShell) => void;
  readonly onSuggest: (text: string) => void;
}) {
  const { capabilities } = useUi();
  const [hello] = useState(() => greeting(new Date().getHours()));
  const unicode = capabilities.unicode;
  const bottom = height >= 16 ? 1 : 0;
  const room = height - composerHeight - 1 - bottom;
  const showLogo =
    unicode &&
    capabilities.color &&
    room >= ATTENNA_LOGO.length + 9 &&
    boxWidth >= ATTENNA_LOGO[0].length;
  const showHello = room >= 4;
  const used = (showLogo ? ATTENNA_LOGO.length + 1 : 0) + (showHello ? 2 : 0);
  // The ideas and the last conversations sit side by side, or only the ideas where it is narrow.
  const lists = room - used >= IDEAS.length + 4;
  const columns = boxWidth >= 72 && recent.length > 0 ? 2 : 1;
  const listWidth = Math.floor((boxWidth - (columns - 1) * 2) / columns);
  const block = used + (lists ? IDEAS.length + 3 : 0);
  const top = Math.max(0, Math.floor((room - block) / 2));
  return (
    <Stack
      id="home"
      width={width}
      height={height}
      flexDirection="column"
      alignItems="center"
      paddingX={0}
    >
      <Stack height={top} flexShrink={0} />
      <Stack width={boxWidth} height={room - top} flexShrink={0} flexDirection="column">
        {showLogo ? (
          <Stack height={ATTENNA_LOGO.length + 1} flexShrink={0} paddingLeft={1}>
            <AttennaLogo />
          </Stack>
        ) : null}
        {showHello ? (
          <Stack height={2} flexShrink={0} flexDirection="row" gap={1} paddingLeft={1}>
            <Text height={1} strong flexShrink={0} wrapMode="none">
              {t(hello)}
            </Text>
            <Text height={1} tone="muted" wrapMode="none" truncate>
              {t("What can I do for you?")}
            </Text>
          </Stack>
        ) : null}
        {lists && empty ? (
          <Stack
            height={IDEAS.length + 2}
            flexShrink={0}
            flexDirection="row"
            gap={2}
            paddingTop={1}
          >
            <Stack width={listWidth} flexDirection="column">
              <ListTitle>{t("Ideas")}</ListTitle>
              {IDEAS.map(([label, start], index) => (
                <Row
                  key={label}
                  id={`attenna-idea-${index}`}
                  mark={unicode ? "●" : "*"}
                  tone="accent"
                  label={t(label)}
                  width={listWidth}
                  onPress={() => onSuggest(t(start))}
                />
              ))}
            </Stack>
            {columns === 2 ? (
              <Stack width={listWidth} flexDirection="column">
                <ListTitle>{t("Recent chats")}</ListTitle>
                {recent.slice(0, RECENT).map((thread, index) => (
                  <Row
                    key={thread.id}
                    id={`attenna-recent-${index}`}
                    label={inlineTerminalText(thread.title)}
                    detail={shortAge(thread.updatedAt)}
                    width={listWidth}
                    onPress={() => onOpenThread(thread)}
                  />
                ))}
              </Stack>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
      <Stack width={boxWidth} height={composerHeight} flexShrink={0} zIndex={1} overflow="visible">
        {composer}
      </Stack>
      <Stack width={boxWidth} height={1} flexShrink={0} flexDirection="row" paddingX={1}>
        {starting ? (
          <Stack height={1} flexGrow={1}>
            <AnimationGate visible={active}>
              <AttennaWorking action={t("Getting ready")} />
            </AnimationGate>
          </Stack>
        ) : (
          <Text
            height={1}
            flexGrow={1}
            flexShrink={1}
            minWidth={0}
            wrapMode="none"
            truncate
            tone={failed ? "danger" : "muted"}
          >
            {message ?? ""}
          </Text>
        )}
        <KeyHint action="commandPalette.toggle" label={t("commands")} />
      </Stack>
    </Stack>
  );
}
