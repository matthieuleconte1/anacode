import {
  splitPendingBackgroundWork,
  type PendingBackgroundWorkItem,
} from "@t3tools/client-runtime/state/thread-execution";
import type { OrchestrationV2TurnItem, ThreadId, TurnItemId } from "@t3tools/contracts";
import type { TuiThread, TuiThreadShell } from "../../connection/models.ts";
import { t } from "../../ui/language.ts";

export interface BackgroundTask extends PendingBackgroundWorkItem {
  readonly startedAt: string | null;
  /** The shell command behind it, when its name does not already say it. */
  readonly command: string | null;
  /** What a subagent is busy with. */
  readonly activity: string | null;
  /** The running command whose output can be read. */
  readonly output: { readonly threadId: ThreadId; readonly itemId: TurnItemId } | null;
}

export interface BackgroundLine {
  readonly title: string;
  /** Nothing moves until the person does something. */
  readonly needsUserAction: boolean;
}

export interface BackgroundWork {
  /** What only the person can finish has its own line, first. */
  readonly lines: readonly BackgroundLine[];
  readonly tasks: readonly BackgroundTask[];
}

const KINDS = {
  command: { one: "a command", many: "commands" },
  monitor: { one: "a watch", many: "watches" },
  subagent: { one: "a subagent", many: "subagents" },
  background_task: { one: "a background task", many: "background tasks" },
} as const;

/** What runs, in the reader's language. The names of the tasks are the agent's own words. */
function workTitle(items: readonly PendingBackgroundWorkItem[], waiting: boolean) {
  const [only] = items;
  if (items.length === 1 && only)
    return `${waiting ? t("Waiting") : t("In progress")} · ${only.label}`;
  const kinds = Object.keys(KINDS) as (keyof typeof KINDS)[];
  const counts = kinds.flatMap((kind) => {
    const count = items.filter((item) => item.kind === kind).length;
    return count === 0
      ? []
      : [count === 1 ? t(KINDS[kind].one) : `${count} ${t(KINDS[kind].many)}`];
  });
  return `${waiting ? t("Waiting") : t("In progress")} · ${counts.join(", ")}`;
}

/** Commands and subagents that keep running after the agent's turn ended. */
export function backgroundWork(
  thread: TuiThread | null,
  shell: TuiThreadShell | undefined,
  /** Whether the server can send what a running command prints. */
  readsOutput: boolean,
): BackgroundWork | null {
  if (!thread) return null;
  // The thread list also knows work older than the loaded history, but goes quiet during a turn.
  const pending =
    (shell && shell.latestTurn?.state !== "running"
      ? shell.pendingBackgroundTasks
      : thread.pendingBackgroundTasks) ?? [];
  if (pending.length === 0) return null;
  const { userAction, background } = splitPendingBackgroundWork(pending);
  const lines = [userAction, background].filter((line) => line !== null);
  const tasks = lines
    .flatMap((line) => line.items)
    .map((item): BackgroundTask => {
      const task = pending.find((candidate) => candidate.taskId === item.taskId)!;
      const key = task.nativeItemId ?? task.taskId;
      const activity = thread.activities.findLast(({ id, payload }) => {
        const source = payload as Partial<OrchestrationV2TurnItem> | null;
        return task.itemId === undefined
          ? id === key ||
              source?.nativeItemRef?.nativeId === key ||
              (source?.type === "subagent" && source.subagentId === task.taskId)
          : String(id) === task.itemId;
      });
      const source = activity?.payload as OrchestrationV2TurnItem | undefined;
      const ran = source?.type === "command_execution" ? source : undefined;
      // An activity's payload is the server's item, but with a status of our own.
      const running =
        (activity?.payload as { readonly status?: string } | undefined)?.status === "inProgress";
      const command = (task.command ?? ran?.input)?.trim() || null;
      return {
        ...item,
        startedAt: source?.startedAt ? activity!.createdAt : null,
        command: command === item.label ? null : command,
        activity:
          source?.type === "subagent"
            ? source.progress?.replace(/\s+/gu, " ").trim() || null
            : null,
        output:
          readsOutput && ran && running
            ? { threadId: task.sourceThreadId ?? ran.threadId, itemId: ran.id }
            : null,
      };
    });
  return {
    lines: lines.map((line) => ({
      // The agent names what it watches, not what it needs: only its reply says that.
      title:
        line === userAction
          ? t("Your turn: see the reply above")
          : workTitle(line.items, line.waiting),
      needsUserAction: line === userAction,
    })),
    tasks,
  };
}

/** The end of what a command printed, without the blank rows after it. */
export function outputTail(text: string, rows: number): readonly string[] {
  return text.trimEnd().split("\n").slice(-rows);
}
