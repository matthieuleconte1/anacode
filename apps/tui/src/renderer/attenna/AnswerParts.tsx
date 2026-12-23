import { useEffect, useRef, useState } from "react";
import stringWidth from "string-width";
import type { AnswerFile } from "../../features/chat/answerFiles.ts";
import { canSpeak, speak } from "../../platform/speech.ts";
import { mix } from "../../ui/color.ts";
import { useUi } from "../../ui/context.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { inlineTerminalText, truncateEnd } from "../../ui/textLayout.ts";
import { t } from "../../ui/language.ts";

const CARD_WIDTH = 58;
const BADGE_WIDTH = 5;

/** One row of the card for a file the answer made. A click anywhere on it opens the file. */
export function FileCardRow({
  file,
  row,
  indent,
  width,
  onOpen,
}: {
  readonly file: AnswerFile;
  readonly row: number;
  readonly indent: number;
  readonly width: number;
  readonly onOpen: (path: string) => void;
}) {
  const { capabilities, theme } = useUi();
  const { unicode, color } = capabilities;
  const columns = Math.max(12, Math.min(CARD_WIDTH, width - indent - 1));
  const inner = columns - 2;
  const [corners, across, side] = unicode
    ? (["╭╮╰╯", "─", "│"] as const)
    : (["++++", "-", "|"] as const);
  const edge = row === 0 ? 0 : 2;
  const room = inner - BADGE_WIDTH - 3;
  const open = row === 1 && room >= 24 ? (unicode ? t("Open ›") : t("Open >")) : "";
  const label = truncateEnd(
    inlineTerminalText(
      row === 1 ? file.name : `${file.kind} · ${file.path.split(/[/\\]/u).at(-1)!}`,
    ),
    Math.max(1, room - open.length - 2),
    unicode,
  );
  const fill = color ? { backgroundColor: theme.panel } : {};
  return (
    <Stack
      height={1}
      width="100%"
      flexShrink={0}
      paddingLeft={indent}
      flexDirection="row"
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        onOpen(file.path);
      }}
    >
      {row === 0 || row === 3 ? (
        <Text key="edge" height={1} tone="border" wrapMode="none" selectable={false}>
          {corners[edge]! + across.repeat(inner) + corners[edge + 1]!}
        </Text>
      ) : (
        <>
          <Text height={1} tone="border" flexShrink={0} selectable={false}>
            {side}
          </Text>
          <Stack key="body" width={inner} height={1} flexShrink={0} flexDirection="row" {...fill}>
            <Text
              height={1}
              width={BADGE_WIDTH + 3}
              flexShrink={0}
              selectable={false}
              wrapMode="none"
            >
              {" "}
              <span
                {...(color
                  ? {
                      bg: mix(theme.panel, theme[file.tone], 0.9),
                      fg: theme.background.slice(0, 7),
                    }
                  : {})}
              >
                {row === 1
                  ? file.badge
                      .padStart(Math.ceil((BADGE_WIDTH + file.badge.length) / 2))
                      .padEnd(BADGE_WIDTH)
                  : " ".repeat(BADGE_WIDTH)}
              </span>
            </Text>
            <Text
              height={1}
              flexGrow={1}
              flexShrink={1}
              minWidth={0}
              wrapMode="none"
              strong={row === 1}
              tone={row === 1 ? "text" : "muted"}
            >
              {label}
            </Text>
            {open ? (
              <Text
                height={1}
                width={open.length + 1}
                flexShrink={0}
                tone="muted"
                selectable={false}
              >
                {open}
              </Text>
            ) : null}
          </Stack>
          <Text height={1} tone="border" flexShrink={0} selectable={false}>
            {side}
          </Text>
        </>
      )}
    </Stack>
  );
}

/** A quiet word that lights up under the mouse. */
export function QuietButton({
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
      width={stringWidth(label) + 2}
      flexShrink={0}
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
      <Text height={1} tone={hovered ? "text" : "muted"} wrapMode="none" selectable={false}>
        {label}
      </Text>
    </Stack>
  );
}

/** What can be done with an answer. */
export function AnswerActions({
  indent,
  text,
  onCopy,
  onRetry,
}: {
  readonly indent: number;
  readonly text: string;
  readonly onCopy: (text: string) => void;
  /** Only the last answer can be asked for again. */
  readonly onRetry?: (() => void) | undefined;
}) {
  const [speaking, setSpeaking] = useState(false);
  const silence = useRef<(() => void) | null>(null);
  useEffect(() => () => silence.current?.(), []);
  return (
    <Stack height={1} width="100%" flexShrink={0} flexDirection="row" paddingLeft={indent - 1}>
      <QuietButton id="answer-copy" label={t("Copy")} onPress={() => onCopy(text)} />
      {canSpeak() ? (
        <QuietButton
          id="answer-listen"
          label={speaking ? t("Stop reading") : t("Read aloud")}
          onPress={() => {
            if (silence.current) {
              silence.current();
              return;
            }
            setSpeaking(true);
            silence.current = speak(text, () => {
              silence.current = null;
              setSpeaking(false);
            });
          }}
        />
      ) : null}
      {onRetry ? <QuietButton id="answer-retry" label={t("Try again")} onPress={onRetry} /> : null}
    </Stack>
  );
}
