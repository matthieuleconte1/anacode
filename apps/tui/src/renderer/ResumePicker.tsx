import { useMemo } from "react";
import type { TuiThreadShell } from "../connection/models.ts";
import { resumableThreads } from "../features/chat/launchChoices.ts";
import { displayPath } from "../ui/displayPath.ts";
import type { ShellThreadRows } from "./AppShell.tsx";
import { CommandPalette, type CommandPaletteItem } from "./CommandPalette.tsx";
import { t } from "../ui/language.ts";

const MINUTE = 60_000;

/** How long ago, the way a list has room for: `5m`, `3h`, `2d`. */
export function shortAge(from: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(from)) / MINUTE));
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return t("now");
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)}h`;
  return t`${Math.floor(minutes / (24 * 60))}d`;
}

export function ResumePicker({
  rows,
  homeFolder,
  height,
  active,
  initialQuery,
  onChoose,
  onClose,
}: {
  readonly rows: ShellThreadRows;
  readonly homeFolder: string | null;
  readonly height: number;
  readonly active: boolean;
  readonly initialQuery?: string;
  readonly onChoose: (thread: TuiThreadShell) => void;
  readonly onClose: () => void;
}) {
  const threads = useMemo(() => resumableThreads(rows.threads), [rows.threads]);
  const items = useMemo<readonly CommandPaletteItem[]>(
    () =>
      threads.map((thread, index) => {
        const project = rows.projects.find((item) => item.id === thread.projectId);
        const here = project !== undefined && project.workspaceRoot === homeFolder;
        return {
          id: thread.id,
          label: thread.title,
          detail: project ? (here ? "" : project.title) : "",
          keywords: `${project?.title ?? ""} ${project ? displayPath(project.workspaceRoot) : ""} ${thread.id}`,
          shortcut: shortAge(thread.updatedAt),
          // This folder's conversations first, each group newest first.
          rank: (here ? threads.length : 0) + threads.length - index,
        };
      }),
    [threads, rows.projects, homeFolder],
  );
  return (
    <CommandPalette
      items={items}
      height={height}
      active={active}
      placeholder={t("Search conversations")}
      {...(initialQuery ? { initialQuery } : {})}
      onChoose={(id) => {
        const thread = threads.find((item) => item.id === id);
        if (thread) onChoose(thread);
      }}
      onClose={onClose}
    />
  );
}
