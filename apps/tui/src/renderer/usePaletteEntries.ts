import { useMemo, useState } from "react";
import type { TuiThreadShell } from "../connection/models.ts";
import { actionKeyLabel, formatChord, type ActionId } from "../app/actions.ts";
import type { ShellCommand } from "../app/state.ts";
import type { ActiveAction } from "../ui/keymap.ts";
import type { CommandPaletteItem } from "./CommandPalette.tsx";
import type { ShellThreadRows } from "./AppShell.tsx";
import { useUi } from "../ui/context.tsx";
import { t } from "../ui/language.ts";

export type PaletteEntry = CommandPaletteItem & {
  readonly target:
    | { readonly type: "action"; readonly run: () => void }
    | { readonly type: "project"; readonly projectId: TuiThreadShell["projectId"] }
    | {
        readonly type: "thread";
        readonly projectId: TuiThreadShell["projectId"];
        readonly threadId: TuiThreadShell["id"];
      };
};

const GROUPS = ["Recent", "Suggested", "Session", "Agent", "Prompt", "System"] as const;
type PaletteGroup = (typeof GROUPS)[number];

const SUGGESTED = new Set<ActionId>([
  "chat.new",
  "thread.resume",
  "composer.chooseModel",
  "face.switch",
]);
const AGENT = new Set<ActionId>(["composer.chooseEffort", "composer.choosePermissions"]);
const SYSTEM = new Set<ActionId>([
  "connection.retry",
  "project.new",
  "settings.open",
  "status.show",
]);

function groupOf({ id, scope }: ActiveAction): PaletteGroup {
  if (SUGGESTED.has(id)) return "Suggested";
  if (AGENT.has(id)) return "Agent";
  if (scope === "app" || SYSTEM.has(id)) return "System";
  return scope === "composer" ? "Prompt" : "Session";
}

/** What to type in the message box for the same thing, shown where no key reaches it. */
const SLASH_COMMANDS: { readonly [Id in ActionId]?: string } = {
  "chat.new": "/new",
  "checkpoint.restore": "/rewind",
  "composer.choosePermissions": "/permissions",
  "diff.toggle": "/diff",
  "background.details": "/tasks",
  "folder.choose": "/cd",
  "git.open": "/git",
  "settings.open": "/config",
  "status.show": "/status",
  "usage.show": "/usage",
  "workspace.open": "/open",
  "workspace.run": "/run",
  "theme.select": "/theme",
  "cursor.select": "/cursor",
  "language.select": "/language",
  "light.select": "/animation",
  "thread.fork": "/fork",
  "thread.resume": "/resume",
};

function shortcutOf(action: ActiveAction, writing: boolean, unicode: boolean) {
  const [first] = action.reachableKeys;
  if (first === undefined) return writing ? SLASH_COMMANDS[action.id] : undefined;
  return first === action.definition.keys[0]
    ? actionKeyLabel(action.definition, unicode)
    : formatChord(first, unicode);
}

function searchExcerpt(snippet: string, query: string) {
  const text = snippet.replace(/\s+/gu, " ").trim();
  const index = text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
  if (index < 0) return text.slice(0, 100);
  const start = Math.max(0, index - 24);
  const end = Math.min(text.length, index + query.length + 52);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

/** The palette's list: active commands, then projects, then threads with any message match. */
export function usePaletteEntries({
  actions,
  rows,
  plain = false,
  unicode,
  searchQuery,
  searchMatches,
  dispatch,
  closePalette,
}: {
  readonly actions: readonly ActiveAction[];
  readonly rows: ShellThreadRows;
  /** Attenna has no projects: conversations are chats, and nothing says where they live. */
  readonly plain?: boolean;
  readonly unicode: boolean;
  readonly searchQuery: string;
  readonly searchMatches: readonly {
    readonly threadId: TuiThreadShell["id"];
    readonly source: string;
    readonly snippet: string;
  }[];
  readonly dispatch: (command: ShellCommand) => void;
  readonly closePalette: () => void;
}) {
  const { language } = useUi();
  const [recentChoices, setRecentChoices] = useState<readonly string[]>([]);
  const paletteEntries = useMemo<readonly PaletteEntry[]>(() => {
    const contentMatchByThreadId = new Map(
      searchMatches.map((match) => [match.threadId, match] as const),
    );
    const writing = actions.some((action) => action.scope === "composer");
    return [
      ...actions
        .filter((action) => action.definition.palette !== false)
        .map((action): PaletteEntry & { readonly group: PaletteGroup } => {
          const key = shortcutOf(action, writing, unicode);
          return {
            group: recentChoices.includes(`action:${action.id}`) ? "Recent" : groupOf(action),
            id: `action:${action.id}`,
            label: plain && action.id === "chat.new" ? t("New chat") : action.title,
            detail: "",
            keywords: `command ${action.definition.keywords ?? ""} ${action.id}`,
            kind: "command",
            ...(key ? { shortcut: key } : {}),
            rank:
              recentChoices.indexOf(`action:${action.id}`) >= 0
                ? 1_000 + recentChoices.indexOf(`action:${action.id}`)
                : Math.min(99, action.definition.hint ?? 0) *
                  (action.definition.hint === 100 ? 0 : 1),
            target: { type: "action", run: () => void action.run() },
          };
        })
        .toSorted((left, right) => GROUPS.indexOf(left.group) - GROUPS.indexOf(right.group)),
      ...rows.threads
        .filter((thread) => !thread.archivedAt)
        .map((thread): PaletteEntry => {
          const project = rows.projects.find((item) => item.id === thread.projectId);
          const contentMatch = contentMatchByThreadId.get(thread.id);
          const contentLabel = contentMatch
            ? `${contentMatch.source === "user" ? t("You") : t("Assistant")}: ${searchExcerpt(contentMatch.snippet, searchQuery)}`
            : null;
          const place = plain ? null : (project?.title ?? t("Unknown project"));
          return {
            id: `thread:${thread.id}`,
            label: thread.title,
            detail: [contentLabel, place].filter((part) => part !== null).join(" · "),
            keywords: `${thread.modelSelection.model} conversation ${contentMatch?.snippet ?? ""}`,
            group: "Conversations",
            kind: "entity",
            rank: recentChoices.includes(`thread:${thread.id}`)
              ? 1_000 + recentChoices.indexOf(`thread:${thread.id}`)
              : 0,
            target: { type: "thread", projectId: thread.projectId, threadId: thread.id },
          };
        }),
      ...(plain ? [] : rows.projects).map((project): PaletteEntry => ({
        id: `project:${project.id}`,
        label: project.title,
        detail: project.workspaceRoot,
        keywords: "workspace repository",
        group: "Projects",
        kind: "entity",
        rank: recentChoices.includes(`project:${project.id}`)
          ? 1_000 + recentChoices.indexOf(`project:${project.id}`)
          : 0,
        target: { type: "project", projectId: project.id },
      })),
    ];
  }, [
    // oxlint-disable-next-line react/memo-dependencies -- `t` names the actions in this language.
    language,
    plain,
    unicode,
    actions,
    searchQuery,
    recentChoices,
    rows.projects,
    rows.threads,
    searchMatches,
  ]);
  const choosePaletteEntry = (id: string) => {
    const entry = paletteEntries.find((item) => item.id === id);
    if (!entry) return;
    closePalette();
    // Later entries rank higher, so the last choice is first the next time the palette opens.
    setRecentChoices((current) => [...current.filter((item) => item !== id), id].slice(-20));
    switch (entry.target.type) {
      case "action":
        entry.target.run();
        break;
      case "project":
        dispatch({ type: "open-project", projectId: entry.target.projectId });
        break;
      case "thread":
        dispatch({
          type: "open-thread",
          projectId: entry.target.projectId,
          threadId: entry.target.threadId,
        });
        break;
    }
  };
  return { paletteEntries, choosePaletteEntry };
}
