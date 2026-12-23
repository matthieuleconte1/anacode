import { useState, type ReactNode } from "react";
import { ACTIONS, type ActionId } from "../../app/actions.ts";
import type { TuiLatestTurn } from "../../connection/models.ts";
import { isThreadWorking, type ThreadActivityPhase } from "../../features/chat/threadActivity.ts";
import { useUi } from "../../ui/context.tsx";
import { Scanner, useColorFade } from "../../ui/motion.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { truncateStart } from "../../ui/displayPath.ts";
import type { ThemeToken } from "../../ui/theme.ts";
import { AnimationGate, ThreadActivityIndicator } from "../../ui/ThreadActivityIndicator.tsx";
import { AttennaWorking } from "../attenna/AttennaScreen.tsx";
import { TurnTiming } from "../../ui/TurnTiming.tsx";
import { t } from "../../ui/language.ts";

export interface FooterHint {
  readonly action: ActionId;
  readonly label: string;
}

const hintChord = (action: ActionId) => {
  const keys: readonly string[] = ACTIONS[action].keys;
  const chord = keys[0]?.replace("escape", "esc").replace("return", "enter") ?? "";
  return chord.split("+").map(t).join("+");
};

/** A key and what it does, the way opencode writes them: the key bright, the rest quiet. */
export function KeyHint({ action, label }: FooterHint) {
  const chord = hintChord(action);
  if (!chord) return null;
  return (
    <Text height={1} flexShrink={0} wrapMode="none" selectable={false}>
      {chord}
      <Muted>{` ${t(label)}`}</Muted>
    </Text>
  );
}

function Muted({ children }: { readonly children: string }) {
  const { theme, capabilities } = useUi();
  return <span {...(capabilities.color ? { fg: theme.muted } : {})}>{children}</span>;
}

/** The line under the message box: what the agent is doing on the left, keys on the right. */
export function FooterRow({
  width,
  phase,
  tone,
  animate,
  timingTurn,
  runningSince,
  message,
  messageTone,
  location,
  detail,
  usage,
  hints,
  stopping,
  onStop,
  action,
}: {
  readonly width: number;
  readonly phase: ThreadActivityPhase;
  /** The color of the message box's bar, which the moving block shares. */
  readonly tone: ThemeToken;
  readonly animate: boolean;
  readonly timingTurn: TuiLatestTurn | null;
  readonly runningSince: string | null;
  readonly message: string;
  readonly messageTone: ThemeToken;
  /** The folder and branch, shown while there is nothing more urgent to say. */
  readonly location: string;
  readonly detail: string;
  readonly usage: string | null;
  readonly hints: readonly FooterHint[];
  readonly stopping: boolean;
  readonly onStop: (() => void) | undefined;
  /** Said in words where the look asks for it. */
  readonly action: string;
}) {
  const { capabilities, face } = useUi();
  const working = isThreadWorking(phase);
  const quiet = phase === "idle" || phase === "completed";
  // Hints are the first thing to go: they are also in help.
  const right = [detail, usage].filter(Boolean).join(" · ");
  const roomForHints = width - right.length - 34;
  let used = 0;
  const shownHints = hints.filter((hint) => {
    used += hint.label.length + hintChord(hint.action).length + 3;
    return used <= roomForHints;
  });
  const left: ReactNode = working ? (
    <Stack height={1} flexShrink={0} flexDirection="row" gap={1} paddingLeft={1}>
      <AnimationGate visible={animate}>
        {face === "attenna" ? (
          <AttennaWorking action={action} />
        ) : (
          <Scanner id="conversation-working" tone={tone} />
        )}
      </AnimationGate>
      {onStop ? <InterruptHint stopping={stopping} onStop={onStop} /> : null}
      <TurnTiming turn={timingTurn} runningSince={runningSince} compact />
    </Stack>
  ) : quiet ? null : (
    <ThreadActivityIndicator phase={phase} visible={animate} />
  );
  return (
    <Stack id="conversation-footer" height={1} flexShrink={0} flexDirection="row" width="100%">
      {left}
      <Text
        id="conversation-message"
        tone={message ? messageTone : "muted"}
        flexGrow={1}
        flexShrink={1}
        minWidth={0}
        height={1}
        wrapMode="none"
        truncate
      >
        {message
          ? `${left ? "  " : ""}${message}`
          : left
            ? ""
            : truncateStart(
                location,
                Math.max(8, width - right.length - used - 4),
                capabilities.unicode,
              )}
      </Text>
      {right ? (
        <Text tone="muted" flexShrink={0} maxWidth="70%" height={1} wrapMode="none" truncate>
          {`  ${right}`}
        </Text>
      ) : null}
      {shownHints.map((hint) => (
        <Stack key={hint.action} height={1} flexShrink={0} paddingLeft={2}>
          <KeyHint {...hint} />
        </Stack>
      ))}
    </Stack>
  );
}

function InterruptHint({
  stopping,
  onStop,
}: {
  readonly stopping: boolean;
  readonly onStop: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <Stack
      id="conversation-cancel-turn"
      height={1}
      flexShrink={0}
      flexDirection="row"
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={(event) => {
        if (event.button !== 0 || stopping) return;
        event.preventDefault();
        event.stopPropagation();
        onStop();
      }}
    >
      {stopping ? (
        <Stopping />
      ) : (
        <>
          <Text height={1} selectable={false}>
            {t("esc")}
          </Text>
          <Text height={1} tone={hovered ? "text" : "muted"} selectable={false}>
            {t(" interrupt")}
          </Text>
        </>
      )}
    </Stack>
  );
}

/** Flashes once when the interrupt is sent, so the key press is seen before the agent stops. */
function Stopping() {
  const { capabilities, theme } = useUi();
  const color = useColorFade(theme.text, theme.warning, 220);
  return (
    <Text
      height={1}
      tone="warning"
      selectable={false}
      {...(capabilities.color ? { fg: color } : {})}
    >
      {t("stopping...")}
    </Text>
  );
}
