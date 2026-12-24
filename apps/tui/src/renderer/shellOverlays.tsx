import type { AtomRegistry } from "effect/reactivity";
import { resolveSnoozePresets } from "@t3tools/client-runtime/state/thread-settled";
import type { ShellOverlayView } from "../app/AppShell.tsx";
import type { ShellCommand, ShellOverlay, ShellState } from "../app/state.ts";
import type { TuiClient } from "../connection/clientRuntime.ts";
import type { FavoriteModel } from "../features/chat/providerChoices.ts";
import type { calculateShellLayout } from "../ui/layout.ts";
import { CheckpointRestore } from "./CheckpointRestore.tsx";
import { CommandPalette, type PaletteSearch } from "./CommandPalette.tsx";
import { FavoriteModelsPanel } from "./FavoriteModelsPanel.tsx";
import { SettingsPanel } from "./SettingsPanel.tsx";
import { HelpPanel } from "./HelpPanel.tsx";
import { NewProjectForm } from "./NewProjectForm.tsx";
import { NewThreadForm } from "./NewThreadForm.tsx";
import { GitBranchPicker } from "./GitBranchPicker.tsx";
import { GitPanel } from "./GitPanel.tsx";
import { PullRequestsPanel, type UnsentNotesGuard } from "./PullRequestsPanel.tsx";
import { ProposedPlanPanel } from "./ProposedPlanPanel.tsx";
import { PullRequestPanel } from "./PullRequestPanel.tsx";
import { RenameThreadDialog } from "./RenameThreadDialog.tsx";
import { FolderPicker } from "./FolderPicker.tsx";
import { ResumePicker } from "./ResumePicker.tsx";
import { UsagePanel } from "./UsagePanel.tsx";
import { StatusPanel } from "./StatusPanel.tsx";
import { resumableThreads } from "../features/chat/launchChoices.ts";
import { DRAFT_THREAD_ID, type DraftClient } from "../features/chat/draftThread.ts";
import { ThreadValue } from "./ThreadValue.tsx";
import { SnoozeCustomDialog } from "./SnoozeCustomDialog.tsx";
import { CursorPicker } from "./CursorPicker.tsx";
import { LanguagePicker } from "./LanguagePicker.tsx";
import { LightPicker } from "./LightPicker.tsx";
import { MachinePicker } from "./MachinePicker.tsx";
import { ThemePicker } from "./ThemePicker.tsx";
import { ThreadActionsForm } from "./ThreadManagement.tsx";
import { ThreadDiff } from "./ThreadDiff.tsx";
import {
  NavigationContextMenu,
  ProjectContextMenu,
  ThreadContextMenu,
} from "./ThreadContextMenu.tsx";
import type { ShellThreadRows } from "./AppShell.tsx";
import type { useThreadTriage } from "./useThreadTriage.ts";
import type { PaletteEntry } from "./usePaletteEntries.ts";
import { t } from "../ui/language.ts";

export interface ShellOverlayContext {
  readonly client: TuiClient;
  readonly registry: AtomRegistry.AtomRegistry;
  readonly state: ShellState;
  readonly dispatch: (command: ShellCommand) => void;
  readonly rows: ShellThreadRows;
  readonly active: boolean;
  readonly width: number;
  readonly height: number;
  readonly layout: ReturnType<typeof calculateShellLayout>;
  readonly shelvesLayout: boolean;
  readonly triage: ReturnType<typeof useThreadTriage>;
  readonly palette: {
    readonly entries: readonly PaletteEntry[];
    readonly search: PaletteSearch;
    readonly onSearchQueryChange: (query: string) => void;
    readonly onChoose: (id: string) => void;
    readonly onClose: () => void;
  };
  readonly favoriteModels: readonly FavoriteModel[];
  readonly updateFavorites: (
    update: (favorites: readonly FavoriteModel[]) => readonly FavoriteModel[],
  ) => void;
  readonly pushOverlay: (overlay: ShellOverlay) => void;
  readonly popOverlay: () => void;
  readonly setUnsentNotes: (guard: UnsentNotesGuard | null) => void;
  readonly focusComposer: () => void;
  readonly draft: DraftClient;
  /** The folder new conversations start in. */
  readonly homeFolder: string | null;
}

/** The view for one entry on the overlay stack, or null when what it points at is gone. */
export function renderShellOverlay(
  overlay: ShellOverlay,
  isTop: boolean,
  {
    client,
    registry,
    state,
    dispatch,
    rows,
    active,
    width,
    height,
    layout,
    shelvesLayout,
    triage,
    palette,
    favoriteModels,
    updateFavorites,
    pushOverlay,
    popOverlay,
    setUnsentNotes,
    focusComposer,
    draft,
    homeFolder,
  }: ShellOverlayContext,
): ShellOverlayView | null {
  const {
    markedThreads,
    snoozeThreads,
    bulkMenuActions,
    chooseBulkMenuAction,
    deleteMarked,
    shelfMenuActions,
    chooseShelfMenuAction,
    chooseThreadAction,
  } = triage;
  const overlayActive = active && isTop;
  const contentRows = (preferred: number) =>
    Math.max(1, Math.min(preferred, layout.bodyHeight) - 2);
  switch (overlay.type) {
    case "help":
      return {
        title: t("Help"),
        size: { width: 80, height: 28 },
        content: (
          <HelpPanel
            active={overlayActive}
            height={contentRows(28)}
            where={state.route === "home" ? "home" : "thread"}
            onClose={popOverlay}
          />
        ),
      };
    case "palette":
      return {
        title: t("Commands"),
        size: { width: 80, height: 28 },
        content: (
          <CommandPalette
            items={palette.entries}
            height={contentRows(28)}
            active={overlayActive}
            search={palette.search}
            onSearchQueryChange={palette.onSearchQueryChange}
            onChoose={palette.onChoose}
            onClose={palette.onClose}
          />
        ),
      };
    case "folder":
      return {
        title: t("Change folder"),
        size: { width: 88, height: 24 },
        content: (
          <FolderPicker
            client={client}
            rows={rows}
            current={homeFolder}
            {...(overlay.path ? { initialPath: overlay.path } : {})}
            height={contentRows(24)}
            active={overlayActive}
            onChoose={(choice) => dispatch({ type: "open-home", ...choice })}
            onClose={popOverlay}
          />
        ),
      };
    case "resume":
      return {
        title: t("Resume a conversation"),
        // Sized to its rows, with the search box, the counter, and the space around them.
        size: {
          width: 88,
          height: Math.max(12, Math.min(24, resumableThreads(rows.threads).length + 7)),
        },
        content: (
          <ResumePicker
            rows={rows}
            homeFolder={homeFolder}
            height={contentRows(
              Math.max(12, Math.min(24, resumableThreads(rows.threads).length + 7)),
            )}
            active={overlayActive}
            {...(overlay.query ? { initialQuery: overlay.query } : {})}
            onChoose={(thread) =>
              dispatch({ type: "open-thread", projectId: thread.projectId, threadId: thread.id })
            }
            onClose={popOverlay}
          />
        ),
      };
    case "status": {
      const shown = overlay.threadId ? client : draft.client;
      return {
        title: t("Status"),
        size: { width: 72, height: 17 },
        content: (
          <ThreadValue client={shown} threadId={overlay.threadId ?? DRAFT_THREAD_ID}>
            {(thread) => (
              <StatusPanel
                client={client}
                thread={thread}
                cwd={
                  thread?.worktreePath ??
                  rows.projects.find((project) => project.id === thread?.projectId)
                    ?.workspaceRoot ??
                  homeFolder
                }
                active={overlayActive}
                onClose={popOverlay}
              />
            )}
          </ThreadValue>
        ),
      };
    }
    case "usage": {
      const size = { width: 116, height: 38 };
      return {
        title: t("Usage"),
        size,
        content: (
          <UsagePanel
            client={client}
            initialView={overlay.view}
            active={overlayActive}
            width={Math.max(1, Math.min(size.width, width - 6) - 2)}
            height={contentRows(size.height)}
            onClose={popOverlay}
          />
        ),
      };
    }
    case "favorite-models":
      return {
        title: t("Favorite models"),
        content: (
          <FavoriteModelsPanel
            client={client}
            favorites={favoriteModels}
            width={Math.max(1, width - 6)}
            height={layout.contentHeight}
            active={overlayActive}
            onChange={updateFavorites}
            onClose={popOverlay}
          />
        ),
      };
    case "settings":
      return {
        title: t("Settings"),
        size: { width: 88, height: 26 },
        content: (
          <SettingsPanel
            client={client}
            height={contentRows(26)}
            active={overlayActive}
            onClose={popOverlay}
            onOpenTheme={() => pushOverlay({ type: "theme" })}
            onOpenCursor={() => pushOverlay({ type: "cursor" })}
            onOpenLight={() => pushOverlay({ type: "light" })}
            onOpenLanguage={() => pushOverlay({ type: "language" })}
            onOpenFavorites={() => pushOverlay({ type: "favorite-models" })}
          />
        ),
      };
    case "theme":
      return {
        title: t("Theme"),
        size: { width: 60, height: 24 },
        content: (
          <ThemePicker active={overlayActive} height={contentRows(24)} onClose={popOverlay} />
        ),
      };
    case "machines":
      return client.machines
        ? {
            title: t("Machines"),
            size: { width: 84, height: 16 },
            content: (
              <MachinePicker
                machines={client.machines}
                here={client.label}
                {...(overlay.link ? { initialQuery: overlay.link } : {})}
                active={overlayActive}
                height={contentRows(16)}
                onClose={popOverlay}
              />
            ),
          }
        : null;
    case "light":
      return {
        title: t("Animation"),
        size: { width: 60, height: 14 },
        content: (
          <LightPicker active={overlayActive} height={contentRows(14)} onClose={popOverlay} />
        ),
      };
    case "language":
      return {
        title: t("Language"),
        size: { width: 60, height: 10 },
        content: (
          <LanguagePicker active={overlayActive} height={contentRows(10)} onClose={popOverlay} />
        ),
      };
    case "cursor":
      return {
        title: t("Text cursor"),
        size: { width: 60, height: 14 },
        content: (
          <CursorPicker active={overlayActive} height={contentRows(14)} onClose={popOverlay} />
        ),
      };
    case "diff":
      return state.threadId
        ? {
            title: t("Thread changes"),
            content: (
              <ThreadDiff
                client={client}
                threadId={state.threadId}
                active={overlayActive}
                width={Math.max(1, width - 6)}
                height={layout.contentHeight}
                {...(overlay.turn !== undefined ? { initialTurn: overlay.turn } : {})}
                onClose={(commented) => {
                  popOverlay();
                  if (commented) focusComposer();
                }}
              />
            ),
          }
        : null;
    case "restore":
      return state.threadId
        ? {
            title: t("Rewind"),
            size: { width: 88, height: 18 },
            content: (
              <CheckpointRestore
                key={state.threadId}
                client={client}
                threadId={state.threadId}
                active={overlayActive}
                width={Math.max(1, Math.min(88, width - 2) - 6)}
                height={contentRows(18)}
                {...(overlay.messageId ? { initialMessageId: overlay.messageId } : {})}
                onForked={(threadId) => {
                  popOverlay();
                  if (state.projectId)
                    dispatch({ type: "open-thread", projectId: state.projectId, threadId });
                }}
                onClose={(restored) => {
                  popOverlay();
                  if (restored) focusComposer();
                }}
              />
            ),
          }
        : null;
    case "pull-request":
      return {
        title: t("Pull request"),
        size: { width: 80, height: 10 },
        content: (
          <PullRequestPanel
            client={client}
            cwd={overlay.cwd}
            branch={overlay.branch}
            active={overlayActive}
            onClose={popOverlay}
          />
        ),
      };
    case "git": {
      const thread = rows.threads.find((item) => item.id === overlay.threadId);
      return {
        title: t("Git"),
        size: { width: 84, height: 18 },
        content: (
          <GitPanel
            client={client}
            cwd={overlay.cwd}
            threadId={overlay.threadId}
            projectId={overlay.projectId}
            active={overlayActive}
            width={Math.max(1, Math.min(84, width - 6) - 2)}
            height={contentRows(18)}
            onClose={popOverlay}
            onViewPullRequest={() => {
              popOverlay();
              pushOverlay({
                type: "pull-request",
                cwd: overlay.cwd,
                branch: thread?.branch ?? null,
              });
            }}
            onPullRequests={() =>
              pushOverlay({ type: "pull-requests", threadId: overlay.threadId })
            }
            onBranches={() =>
              pushOverlay({
                type: "git-branches",
                cwd: overlay.cwd,
                threadId: overlay.threadId,
              })
            }
          />
        ),
      };
    }
    case "git-branches":
      return {
        title: t("Switch branch"),
        size: { width: 84, height: 24 },
        content: (
          <GitBranchPicker
            client={client}
            cwd={overlay.cwd}
            threadId={overlay.threadId}
            active={overlayActive}
            height={contentRows(24)}
            onClose={popOverlay}
          />
        ),
      };
    case "pull-requests": {
      const thread = rows.threads.find((item) => item.id === overlay.threadId);
      return {
        title: t("Pull requests"),
        size: { width: 110, height: 40 },
        content: thread ? (
          <PullRequestsPanel
            client={client}
            source={{
              modelSelection: thread.modelSelection,
              runtimeMode: thread.runtimeMode,
              workspaceRoot: (projectId) =>
                rows.projects.find((project) => project.id === projectId)?.workspaceRoot ?? null,
            }}
            active={overlayActive}
            width={Math.max(1, Math.min(110, width - 6) - 2)}
            height={contentRows(40)}
            onClose={popOverlay}
            onOpenThread={(projectId, threadId) => {
              popOverlay();
              dispatch({ type: "open-thread", projectId, threadId });
            }}
            onUnsentNotes={setUnsentNotes}
          />
        ) : null,
      };
    }
    case "plan": {
      const thread = rows.threads.find((item) => item.id === overlay.threadId);
      return {
        title: t("Proposed plan"),
        size: { width: 110, height: 40 },
        content: (
          <ProposedPlanPanel
            client={client}
            threadId={overlay.threadId}
            cwd={
              thread?.worktreePath ??
              rows.projects.find((project) => project.id === thread?.projectId)?.workspaceRoot ??
              null
            }
            active={overlayActive}
            width={Math.max(1, Math.min(110, width - 6) - 2)}
            height={contentRows(40)}
            onClose={popOverlay}
            onRefine={() => {
              popOverlay();
              void client.actions.setInteractionMode(registry, overlay.threadId, "plan");
              focusComposer();
            }}
            onOpenThread={(threadId) => {
              const next = rows.threads.find((item) => item.id === threadId);
              dispatch({
                type: "open-thread",
                projectId: next?.projectId ?? thread?.projectId ?? state.projectId!,
                threadId,
              });
            }}
          />
        ),
      };
    }
    case "new-project":
      return {
        title: t("New project"),
        size: { width: 96, height: 24 },
        content: (
          <NewProjectForm
            client={client}
            height={contentRows(24)}
            onClose={popOverlay}
            onCreated={(projectId) => dispatch({ type: "open-home", projectId })}
          />
        ),
      };
    case "new-thread":
      return {
        title: t("New thread"),
        size: { width: 96, height: 20 },
        content: (
          <NewThreadForm
            client={client}
            projectId={state.projectId}
            projects={rows.projects}
            favoriteModels={favoriteModels}
            height={contentRows(20)}
            onClose={popOverlay}
            onCreated={(projectId, threadId) =>
              dispatch({ type: "open-thread", projectId, threadId })
            }
          />
        ),
      };
    case "manage": {
      const thread = rows.threads.find((item) => item.id === overlay.threadId);
      return thread
        ? {
            title: thread.archivedAt ? t("Manage archived thread") : t("Manage thread"),
            size: { width: 72, height: 12 },
            content: (
              <ThreadActionsForm
                client={client}
                initialAction={overlay.initialAction ?? "rename"}
                orphanedWorktree={
                  thread.worktreePath &&
                  !rows.threads.some(
                    (other) => other.id !== thread.id && other.worktreePath === thread.worktreePath,
                  )
                    ? {
                        cwd:
                          rows.projects.find((project) => project.id === thread.projectId)
                            ?.workspaceRoot ?? thread.worktreePath,
                        path: thread.worktreePath,
                      }
                    : null
                }
                thread={thread}
                active={overlayActive}
                onClose={popOverlay}
                onRemoved={() => {
                  popOverlay();
                  if (state.route === "conversation" && state.threadId === thread.id)
                    dispatch({ type: "back" });
                }}
              />
            ),
          }
        : null;
    }
    case "rename": {
      const thread = rows.threads.find((item) => item.id === overlay.threadId);
      return thread
        ? {
            floating: true,
            content: (
              <RenameThreadDialog
                key={thread.id}
                client={client}
                thread={thread}
                onClose={popOverlay}
              />
            ),
          }
        : null;
    }
    case "project-scope":
      return {
        title: t("Filter by project"),
        size: { width: 72, height: 18 },
        content: (
          <CommandPalette
            items={[
              {
                id: "all",
                label: t("All projects"),
                detail: "",
                current: !state.projectScope,
                rank: 2_000,
              },
              ...rows.projects.map((project) => ({
                id: project.id,
                label: project.title,
                detail: project.workspaceRoot,
                current: project.id === state.projectScope,
                rank: project.id === state.projectScope ? 1_000 : 0,
              })),
            ]}
            height={contentRows(18)}
            active={overlayActive}
            placeholder={t("Filter projects")}
            onChoose={(id) => {
              popOverlay();
              dispatch({
                type: "set-project-scope",
                projectId: rows.projects.find((project) => project.id === id)?.id ?? null,
              });
            }}
            onClose={popOverlay}
          />
        ),
      };
    case "snooze-menu": {
      const threads = rows.threads.filter((item) => overlay.threadIds.includes(item.id));
      const presets = resolveSnoozePresets(new Date());
      return threads.length > 0
        ? {
            floating: true,
            content: (
              <NavigationContextMenu
                id="snooze"
                x={overlay.x}
                y={overlay.y}
                width={width}
                height={height}
                actions={[
                  ...presets.map((preset) => ({
                    action: preset.id as string,
                    label: `${preset.label} (${preset.whenLabel})`,
                  })),
                  { action: "custom", label: t("Custom...") },
                ]}
                onChoose={(id) => {
                  popOverlay();
                  if (id === "custom") {
                    pushOverlay({ type: "snooze-custom", threadIds: overlay.threadIds });
                    return;
                  }
                  const preset = presets.find((candidate) => candidate.id === id);
                  if (preset) snoozeThreads(threads, preset.snoozedUntil);
                }}
                onClose={popOverlay}
              />
            ),
          }
        : null;
    }
    case "snooze-custom": {
      const threads = rows.threads.filter((item) => overlay.threadIds.includes(item.id));
      return threads.length > 0
        ? {
            floating: true,
            content: (
              <SnoozeCustomDialog
                count={threads.length}
                onSnooze={(until) => {
                  popOverlay();
                  snoozeThreads(threads, until);
                }}
                onClose={popOverlay}
              />
            ),
          }
        : null;
    }
    case "bulk-menu":
      return markedThreads.length > 0
        ? {
            floating: true,
            content: (
              <NavigationContextMenu
                id="bulk-thread"
                x={overlay.x}
                y={overlay.y}
                width={width}
                height={height}
                actions={bulkMenuActions()}
                onChoose={(action) => chooseBulkMenuAction(action, overlay.x, overlay.y)}
                onClose={popOverlay}
              />
            ),
          }
        : null;
    case "bulk-delete":
      return {
        floating: true,
        content: (
          <NavigationContextMenu
            id="bulk-delete"
            x={overlay.x}
            y={overlay.y}
            width={width}
            height={height}
            // Cancel comes first, so Enter on a menu that just opened can never delete.
            actions={[
              { action: "cancel", label: t("Cancel") },
              {
                action: "delete",
                label: t`Delete ${markedThreads.length} ${markedThreads.length === 1 ? t("thread") : t("threads")}`,
              },
            ]}
            onChoose={(action) => {
              popOverlay();
              if (action === "delete") void deleteMarked();
            }}
            onClose={popOverlay}
          />
        ),
      };
    case "thread-menu": {
      const thread = rows.threads.find((item) => item.id === overlay.threadId);
      if (thread && shelvesLayout)
        return {
          floating: true,
          content: (
            <NavigationContextMenu
              key={thread.id}
              id="thread-context"
              x={overlay.x}
              y={overlay.y}
              width={width}
              height={height}
              actions={shelfMenuActions(thread)}
              onChoose={(action) => chooseShelfMenuAction(thread, action, overlay.x, overlay.y)}
              onClose={popOverlay}
            />
          ),
        };
      return thread
        ? {
            floating: true,
            content: (
              <ThreadContextMenu
                key={thread.id}
                x={overlay.x}
                y={overlay.y}
                width={width}
                height={height}
                archived={thread.archivedAt !== null}
                onChoose={(action) => void chooseThreadAction(thread.id, action)}
                onClose={popOverlay}
              />
            ),
          }
        : null;
    }
    case "project-menu":
      return {
        floating: true,
        content: (
          <ProjectContextMenu
            key={overlay.projectId}
            x={overlay.x}
            y={overlay.y}
            width={width}
            height={height}
            onChoose={() => {
              popOverlay();
              dispatch({ type: "open-home", projectId: overlay.projectId });
            }}
            onClose={popOverlay}
          />
        ),
      };
  }
}
