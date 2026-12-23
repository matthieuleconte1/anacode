import type { TuiThread } from "../../connection/models.ts";

export interface SessionTodo {
  readonly text: string;
  readonly status: "pending" | "running" | "completed";
}

export interface SessionFile {
  readonly path: string;
  readonly additions: number;
  readonly deletions: number;
}

/** The agent's current list. It rewrites the whole list each time, so only the last one counts. */
export function sessionTodos(thread: TuiThread): readonly SessionTodo[] {
  const latest = thread.activities.findLast((activity) => activity.kind === "todo_list");
  const steps = (latest?.payload as { readonly steps?: unknown } | null | undefined)?.steps;
  if (!Array.isArray(steps)) return [];
  return steps.flatMap((step: { readonly text?: unknown; readonly status?: unknown } | null) =>
    typeof step?.text === "string"
      ? [
          {
            text: step.text,
            status:
              step.status === "completed"
                ? "completed"
                : step.status === "running"
                  ? "running"
                  : "pending",
          },
        ]
      : [],
  );
}

/** Every file the thread's turns changed, with the changes added up. */
export function sessionFiles(thread: TuiThread, cwd: string | null): readonly SessionFile[] {
  const files = new Map<string, SessionFile>();
  const root = cwd ? `${cwd.replace(/\/$/u, "")}/` : null;
  for (const checkpoint of thread.checkpoints) {
    for (const file of checkpoint.files) {
      const path = root && file.path.startsWith(root) ? file.path.slice(root.length) : file.path;
      const known = files.get(path);
      files.set(path, {
        path,
        additions: (known?.additions ?? 0) + file.additions,
        deletions: (known?.deletions ?? 0) + file.deletions,
      });
    }
  }
  return [...files.values()].toSorted((left, right) => left.path.localeCompare(right.path));
}
