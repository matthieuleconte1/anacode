import { useAtomValue } from "@effect/atom-react";
import type { CommandOutputView } from "@t3tools/client-runtime/state/command-output";
import type { ThreadId } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useEffect, useState } from "react";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import {
  outputTail,
  type BackgroundTask,
  type BackgroundWork,
} from "../../features/chat/backgroundWork.ts";
import { normalizeTerminalText } from "../../features/chat/terminalText.ts";
import { useThemeColor, useUi } from "../../ui/context.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { inlineTerminalText } from "../../ui/textLayout.ts";
import { formatTurnDuration } from "../../ui/turnTimingFormat.ts";
import { t } from "../../ui/language.ts";

const OUTPUT_ROWS = 6;
const LISTED_TASKS = 4;
const NO_OUTPUT: Atom.Atom<AsyncResult.AsyncResult<CommandOutputView, unknown>> = Atom.make(
  AsyncResult.initial<CommandOutputView, unknown>(),
);

/** One task is named on its line, unless that line tells the person what to do instead. */
const listsTasks = (tasks: readonly BackgroundTask[]) =>
  tasks.length > 1 || tasks.some((task) => task.needsUserAction);

/** Whether there is more to see than the line already says. */
export const hasBackgroundDetails = ({ tasks }: BackgroundWork) =>
  listsTasks(tasks) ||
  tasks.some((task) => task.command || task.output || task.childThreadId || task.activity);

/** Rows it takes, within `room`: its lines always show, and the details give way first. */
export function backgroundWorkHeight(work: BackgroundWork | null, open: boolean, room: number) {
  if (!work) return 0;
  const lines = work.lines.length;
  if (!open || !hasBackgroundDetails(work)) return lines;
  const listed = listsTasks(work.tasks) ? Math.min(LISTED_TASKS, work.tasks.length) : 0;
  const command = work.tasks.some((task) => task.command ?? task.activity) ? 1 : 0;
  const output = work.tasks.some((task) => task.output) ? OUTPUT_ROWS : 0;
  // One more for the space under the details.
  return lines + Math.max(0, Math.min(room - lines, listed + command + output + 1));
}

function Word({
  id,
  label,
  disabled = false,
  onPress,
}: {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <Stack
      id={id}
      height={1}
      flexShrink={0}
      paddingLeft={2}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        if (!disabled) onPress();
      }}
    >
      <Text
        height={1}
        strong
        wrapMode="none"
        selectable={false}
        tone={disabled ? "muted" : hovered ? "accent" : "text"}
      >
        {label}
      </Text>
    </Stack>
  );
}

/** Ticks once a second, because a wait can last for hours. */
function Elapsed({ since }: { readonly since: string }) {
  const [now, setNow] = useState(() => Effect.runSync(Clock.currentTimeMillis));
  useEffect(() => {
    const fiber = Effect.runFork(
      Effect.forever(
        Effect.sleep("1 second").pipe(Effect.andThen(Clock.currentTimeMillis), Effect.map(setNow)),
      ),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, []);
  return (
    <Text tone="muted" height={1} flexShrink={0} wrapMode="none" selectable={false}>
      {`  ${formatTurnDuration(now - Date.parse(since))}`}
    </Text>
  );
}

function Output({
  client,
  task,
  rows,
}: {
  readonly client: TuiClient;
  readonly task: BackgroundTask;
  readonly rows: number;
}) {
  const result = useAtomValue(
    task.output && client.commandOutput
      ? client.commandOutput(task.output.threadId, task.output.itemId)
      : NO_OUTPUT,
  );
  const view = Option.getOrNull(AsyncResult.value(result));
  const text = view ? normalizeTerminalText(view.output.text) : "";
  if (!text.trim())
    return (
      <Text tone="muted" height={1} wrapMode="none">
        {AsyncResult.isFailure(result)
          ? t("The output could not be loaded.")
          : view
            ? t("No output yet.")
            : t("Loading output...")}
      </Text>
    );
  return outputTail(text, rows).map((line, index) => (
    // oxlint-disable-next-line react/no-array-index-key -- Rows of a moving window have no identity.
    <Text key={index} tone="muted" height={1} flexShrink={0} wrapMode="none" truncate>
      {line || " "}
    </Text>
  ));
}

/** What still runs after the agent's turn, how long it has been, and a way to look or stop it. */
export function BackgroundWorkRow({
  client,
  work,
  height,
  open,
  stopping,
  onToggle,
  onStop,
  onOpenThread,
}: {
  readonly client: TuiClient;
  readonly work: BackgroundWork;
  readonly height: number;
  readonly open: boolean;
  readonly stopping: boolean;
  readonly onToggle: () => void;
  /** Absent while a turn runs, because stopping would end that first. */
  readonly onStop: (() => void) | undefined;
  readonly onOpenThread: (threadId: ThreadId) => void;
}) {
  const { capabilities } = useUi();
  const surface = useThemeColor("panel");
  const [chosenId, setChosenId] = useState<string | null>(null);
  const { tasks, lines } = work;
  const only = tasks.length === 1 ? tasks[0] : undefined;
  const chosen =
    tasks.find((task) => task.taskId === chosenId) ?? tasks.find((task) => task.output) ?? tasks[0];
  const detailRows = height - lines.length - 1;
  const listed = listsTasks(tasks)
    ? Math.min(LISTED_TASKS, tasks.length, Math.max(0, detailRows))
    : 0;
  const about = chosen?.command ? `$ ${chosen.command}` : (chosen?.activity ?? null);
  const outputRows = detailRows - listed - (about ? 1 : 0);
  const from = Math.max(0, Math.min(tasks.length - listed, tasks.indexOf(chosen!) - listed + 1));
  return (
    <Stack id="background-work" height={height} flexShrink={0} width="100%" flexDirection="column">
      {lines.map((line, index) => (
        <Stack key={line.title} height={1} flexShrink={0} flexDirection="row">
          <Text tone={line.needsUserAction ? "warning" : "muted"} height={1} flexShrink={0}>
            {capabilities.unicode ? "• " : "* "}
          </Text>
          <Text
            tone={line.needsUserAction ? "warning" : "muted"}
            height={1}
            flexShrink={1}
            minWidth={0}
            wrapMode="none"
            truncate
          >
            {inlineTerminalText(line.title)}
          </Text>
          {index === lines.length - 1 ? (
            <>
              {only?.startedAt ? <Elapsed since={only.startedAt} /> : null}
              {hasBackgroundDetails(work) ? (
                <Word
                  id="background-work-details"
                  label={open ? t("Hide") : t("Details")}
                  onPress={onToggle}
                />
              ) : null}
              {onStop ? (
                <Word
                  id="background-work-stop"
                  label={stopping ? t("Stopping...") : t("Stop")}
                  disabled={stopping}
                  onPress={onStop}
                />
              ) : null}
            </>
          ) : null}
        </Stack>
      ))}
      {open && detailRows > 0 && chosen ? (
        <Stack
          id="background-work-panel"
          height={detailRows}
          flexShrink={0}
          flexDirection="column"
          paddingX={1}
          overflow="hidden"
          {...(surface ? { backgroundColor: surface } : {})}
        >
          {tasks.slice(from, from + listed).map((task) => (
            <Stack
              key={task.taskId}
              id={`background-task-${task.taskId}`}
              height={1}
              flexShrink={0}
              flexDirection="row"
              onMouseDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                if (task.childThreadId) onOpenThread(task.childThreadId);
                else setChosenId(task.taskId);
              }}
            >
              <Text
                height={1}
                flexShrink={1}
                minWidth={0}
                strong={task === chosen}
                tone={task === chosen ? "text" : "muted"}
                wrapMode="none"
                truncate
                selectable={false}
              >
                {inlineTerminalText(task.label)}
              </Text>
              {task.startedAt ? <Elapsed since={task.startedAt} /> : null}
              {task.childThreadId ? (
                <Text height={1} flexShrink={0} tone="accent" selectable={false}>
                  {t("  Open")}
                </Text>
              ) : null}
            </Stack>
          ))}
          {only?.childThreadId ? (
            <Word
              id="background-work-open"
              label={t("Open conversation")}
              onPress={() => onOpenThread(only.childThreadId!)}
            />
          ) : about && detailRows > listed ? (
            <Text height={1} flexShrink={0} wrapMode="none" truncate>
              {inlineTerminalText(about)}
            </Text>
          ) : null}
          {chosen.output && outputRows > 0 ? (
            <Output key={chosen.taskId} client={client} task={chosen} rows={outputRows} />
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  );
}
