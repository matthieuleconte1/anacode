import { ThreadId, type OrchestrationProjectShell } from "@t3tools/contracts";
import type { TuiThreadShell } from "../connection/models.ts";
import { useAtomValue, RegistryContext } from "@effect/atom-react";
import type { KeyEvent } from "@opentui/core";
import { useRenderer, useSelectionHandler, useTerminalDimensions } from "@opentui/react";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";
import { useMemo, useContext, useEffect, useState, useCallback, useRef } from "react";
import { findProjectByPath, isScratchProject } from "@t3tools/client-runtime/state/projects";
import { connectionStatus } from "../features/chat/connectionStatus.ts";
import { sortSidebarThreads } from "../app/threadOrder.ts";
import { calculateShellLayout } from "../ui/layout.ts";
import { AppShellView, useAppShellState } from "../app/AppShell.tsx";
import type { ActionId } from "../app/actions.ts";
import { useActiveActions, useKeyLayer, useKeymap } from "../ui/keymap.ts";
import { useToast } from "../ui/StatusLine.tsx";
import { useUi } from "../ui/context.tsx";
import { FACES, otherFace, type Face } from "../ui/face.ts";
import { ATTENNA_HEADER_HEIGHT, AttennaScreen } from "./attenna/AttennaScreen.tsx";
import { projectColor } from "../ui/projectColor.ts";
import { inlineTerminalText, truncateEnd } from "../ui/textLayout.ts";
import {
  createInitialShellState,
  nextSidebarView,
  shelvesBrowsing,
  sidebarThreads,
  topOverlay,
  type ShellCommand,
  type ShellOverlay,
  type ShellRoute,
  type ShellState,
} from "../app/state.ts";
import {
  buildShelfRows,
  createInboxTracker,
  resolveShelfCursor,
  resolveShelfStatus,
  SETTLED_FIRST_PAGE,
  threadRowsOf,
  type ShelfRow,
} from "../app/threadShelves.ts";
import type { TuiClient } from "../connection/clientRuntime.ts";
import { Conversation } from "./Conversation.tsx";
import { Home } from "./home/Home.tsx";
import { projectForFolder } from "../features/projects/projectForFolder.ts";
import {
  applyLaunchChoices,
  namedThread,
  resumableThreads,
  type LaunchChoices,
} from "../features/chat/launchChoices.ts";
import { threadAction } from "../features/chat/threadAction.ts";
import type { OpenConversation } from "../cli/farewell.ts";
import { copyText } from "../platform/clipboard.ts";
import type { AppCommandCall } from "../features/chat/appCommands.ts";
import { makeDraftClient } from "../features/chat/draftThread.ts";
import { ActivityClockProvider } from "../ui/ThreadActivityIndicator.tsx";
import { ThemeRoot, useThemeControl } from "./ThemeRoot.tsx";
import type { FavoriteModel } from "../features/chat/providerChoices.ts";
import { QueuedMessages } from "./QueuedMessages.tsx";

import type { UnsentNotesGuard } from "./PullRequestsPanel.tsx";
import { renderShellOverlay } from "./shellOverlays.tsx";
import { usePaletteEntries } from "./usePaletteEntries.ts";
import { useThreadTriage } from "./useThreadTriage.ts";
import { NEW_TAB, ThreadTabBar } from "./ThreadTabBar.tsx";
import { useThreadTabs } from "./useThreadTabs.ts";
import { threadVisitAt } from "../features/threads/management.ts";
import { createSoundTracker } from "../features/chat/notificationSounds.ts";
import { createNotificationAudio } from "../platform/notificationAudio.ts";
import { t } from "../ui/language.ts";
import { TUI_VERSION } from "../version.ts";

const UPDATE_NOTICE_MS = 8_000;
const NO_SESSION_ERROR = Atom.make<string | null>(null);
/** What the palette leaves out in Attenna, where there is no project to work on. */
const CODE_ACTIONS: ReadonlySet<ActionId> = new Set([
  "chat.newWithOptions",
  "diff.toggle",
  "folder.choose",
  "git.open",
  "project.new",
  "pullRequest.open",
  "pullRequests.show",
  "sidebar.layout",
  "sidebar.showArchived",
  "sidebar.toggle",
  "sidebar.toggleSubagents",
  "tabs.toggle",
  "terminal.toggle",
  "theme.select",
  "theme.transparent",
  "threads.browse",
  "workspace.run",
]);
const NO_REPLY = Atom.make(false);
const NO_SCRATCH = Atom.make<string | null>(null);
/** Ages and snooze wake times are derived from the clock, and none of them need finer than this. */
const SHELF_CLOCK_MS = 30_000;

/** The sidebar's rows, sorted and including archived threads. */
export interface ShellThreadRows {
  readonly projects: readonly OrchestrationProjectShell[];
  readonly threads: readonly TuiThreadShell[];
}

/** What the command line asked for. */
export interface LaunchIntent extends LaunchChoices {
  /** Which side of the app its command opens. */
  readonly face?: Face;
  /** The folder the app was started in. */
  readonly folder: string;
  /** Instead of a new conversation: the last one here, or a chosen one. */
  readonly open?:
    | { readonly type: "continue" }
    | { readonly type: "resume"; readonly query: string };
}

export interface AppShellProps {
  readonly client: TuiClient;
  readonly initialRoute?: ShellRoute;
  readonly launch?: LaunchIntent;
  readonly face?: Face;
  readonly onFaceChange?: (face: Face) => void;
  /** How to confirm leaving, while the app waits for that second press. */
  readonly exitHint?: string | null;
  readonly onExit?: () => void;
  /** The conversation on screen, or null outside of one. */
  readonly onConversationChange?: (open: OpenConversation | null) => void;
  readonly onStateChange?: (state: ShellState) => void;
  readonly active?: boolean;
  readonly onTerminalFocusChange?: (focused: boolean) => void;
  readonly searchDebounceMs?: number;
  /** Unsent pull request review notes that closing the TUI would lose, like "1 note on #42". */
  readonly onUnsentNotesChange?: (summary: string | null) => void;
}

export function AppShell(props: AppShellProps) {
  return (
    <ThemeRoot client={props.client} face={props.face ?? "anacode"}>
      <AppShellContent {...props} />
    </ThemeRoot>
  );
}

function AppShellContent({
  client,
  initialRoute = "projects",
  launch,
  onFaceChange,
  exitHint = null,
  onExit,
  onConversationChange,
  onStateChange,
  active = true,
  onTerminalFocusChange,
  searchDebounceMs = 200,
  onUnsentNotesChange,
}: AppShellProps) {
  const renderer = useRenderer();
  const { capabilities, theme, face } = useUi();
  const { clear, saveClear } = useThemeControl();
  const attenna = face === "attenna";
  const shell = useAtomValue(client.shell);
  const connection = useAtomValue(client.connection);
  const sessionError = useAtomValue(client.session?.error ?? NO_SESSION_ERROR);
  const registry = useContext(RegistryContext);
  const { width, height } = useTerminalDimensions();
  const layout = calculateShellLayout(width, height);
  const [composerFocusRequest, setComposerFocusRequest] = useState(0);
  const [paletteSearchQuery, setPaletteSearchQuery] = useState("");
  const threadSearch = useAtomValue(client.threadSearch(paletteSearchQuery));
  const [notice, setNotice] = useToast();
  const copy = (text: string) => {
    const copied = copyText(renderer, text);
    setNotice({
      text: copied ? t("Copied to clipboard") : t("Copy is not available in this terminal"),
      failed: !copied,
    });
  };
  useSelectionHandler((selection) => {
    const text = selection.getSelectedText();
    if (text) copy(text);
  });
  const snapshot = Option.getOrNull(shell.snapshot);
  const [soundsEnabled, setSoundsEnabled] = useState(client.session?.soundsEnabled ?? true);
  const [favoriteModels, setFavoriteModels] = useState<readonly FavoriteModel[]>(
    () => client.session?.favoriteModels() ?? [],
  );
  const [trackSounds] = useState(createSoundTracker);
  const audio = useRef<ReturnType<typeof createNotificationAudio> | null>(null);
  useEffect(() => {
    audio.current = createNotificationAudio();
    return () => {
      audio.current?.close();
      audio.current = null;
    };
  }, []);
  const archived = useAtomValue(client.archivedThreads);
  const scratchRoot = useAtomValue(client.scratch?.root ?? NO_SCRATCH);
  const rows = useMemo(() => {
    // Conversations that belong to no project are Attenna's, and the only ones it knows.
    const all = snapshot?.projects ?? [];
    const scratch = new Set(
      all.filter((project) => isScratchProject(project, scratchRoot)).map(({ id }) => id),
    );
    const projects = all.filter((project) => scratch.has(project.id) === attenna);
    return {
      projects: projects.toSorted(
        (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
      ),
      threads: sortSidebarThreads(
        [
          ...(snapshot?.threads ?? []).filter((thread) => thread.archivedAt === null),
          ...archived.threads,
        ].filter((thread) => scratch.has(thread.projectId) === attenna),
      ),
    };
  }, [snapshot, archived.threads, attenna, scratchRoot]);
  // Both sides may be open at once, so each only sounds for the conversations it lists.
  useEffect(() => {
    const live =
      connection.phase === "connected" && shell.status === "live" && Option.isNone(shell.error);
    const sound = trackSounds(rows.threads, live);
    if (!soundsEnabled || !live) audio.current?.stop();
    else if (sound) audio.current?.play(sound, face);
  }, [rows.threads, connection.phase, shell.status, shell.error, soundsEnabled, trackSounds, face]);
  const saveShell = useCallback(
    (state: ShellState) => {
      onStateChange?.(state);
      if (snapshot !== null) client.session?.saveShell(state);
    },
    [client, onStateChange, snapshot],
  );
  const [state, dispatch] = useAppShellState(
    rows,
    snapshot !== null,
    initialRoute,
    saveShell,
    useMemo(() => {
      const previous = client.session?.shell;
      // A launch from the command line starts fresh; only how the lists look is kept.
      const saved: ShellState | undefined =
        launch && previous ? { ...previous, route: "home", overlays: [] } : previous;
      return client.session?.sidebarLayout() === "shelves"
        ? {
            ...(saved ?? createInitialShellState(initialRoute)),
            sidebarLayout: "shelves" as const,
            sidebarView:
              saved?.sidebarView === "archived" ? ("archived" as const) : ("recent" as const),
          }
        : saved;
    }, [client, initialRoute, launch]),
  );
  const shelvesLayout = state.sidebarLayout === "shelves";
  const shelvesActive = shelvesBrowsing(state);
  const threadCapabilities = useAtomValue(client.threadCapabilities);
  const live =
    connection.phase === "connected" && shell.status === "live" && Option.isNone(shell.error);
  const [shelfNow, setShelfNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    if (!shelvesLayout) return;
    setShelfNow(new Date().toISOString());
    // @effect-diagnostics-next-line globalTimers:off - A view clock tied to this effect's lifetime.
    const timer = setInterval(() => setShelfNow(new Date().toISOString()), SHELF_CLOCK_MS);
    return () => clearInterval(timer);
  }, [shelvesLayout]);
  // Message search hits the server, so it waits for a pause in typing as the palette's does.
  const [shelfSearchQuery, setShelfSearchQuery] = useState("");
  useEffect(() => {
    const query = shelvesActive ? (state.filter ?? "") : "";
    if (query === "") {
      setShelfSearchQuery("");
      return;
    }
    // @effect-diagnostics-next-line globalTimers:off - Debounce tied to this effect's lifetime.
    const timer = setTimeout(() => setShelfSearchQuery(query), searchDebounceMs);
    return () => clearTimeout(timer);
  }, [shelvesActive, state.filter, searchDebounceMs]);
  const shelfSearch = useAtomValue(client.threadSearch(shelfSearchQuery));
  const [inboxVersion, bumpInbox] = useState(0);
  const [inboxTracker] = useState(() =>
    createInboxTracker(() => bumpInbox((version) => version + 1)),
  );
  useEffect(() => () => inboxTracker.dispose(), [inboxTracker]);
  const [filtering, setFiltering] = useState(false);
  const scopeReachable = rows.projects.length > 0 && !filtering && state.filter === undefined;
  const shelfRows = useMemo<readonly ShelfRow[]>(() => {
    if (!shelvesActive) return [];
    const threads = sidebarThreads(rows.threads, state);
    // While disconnected nothing is known to be working, and nothing may reorder on stale data.
    if (live) inboxTracker.observe(threads, threadCapabilities, Date.now());
    return buildShelfRows({
      threads,
      capabilities: threadCapabilities,
      isWorking: (id) => live && inboxTracker.isWorking(id),
      returnedAt: inboxTracker.returnedAt,
      now: shelfNow,
      live,
      projectScope: state.projectScope ?? null,
      scopeReachable,
      expandedShelves: state.expandedShelves ?? [],
      settledLimit: state.settledLimit ?? SETTLED_FIRST_PAGE,
      openThreadId: state.route === "conversation" ? state.threadId : null,
      filter: state.filter ?? "",
      searchMatches: shelfSearch.matches,
    });
    // Only what the rows read: a new `state` object alone must not rebuild them on every keystroke.
  }, [
    shelvesActive,
    rows.threads,
    state.showSubagents,
    threadCapabilities,
    shelfNow,
    live,
    state.projectScope,
    scopeReachable,
    state.expandedShelves,
    state.settledLimit,
    state.route,
    state.threadId,
    state.filter,
    shelfSearch.matches,
    inboxTracker,
    inboxVersion,
  ]);
  const lastShelfCursor = useRef(0);
  const shelfCursor = shelvesActive
    ? resolveShelfCursor(shelfRows, state, lastShelfCursor.current)
    : -1;
  if (shelfCursor >= 0 && state.route !== "conversation") lastShelfCursor.current = shelfCursor;
  const shelfRow = shelfCursor >= 0 ? shelfRows[shelfCursor] : undefined;
  const shelfThreadRows = threadRowsOf(shelfRows);
  // Everything that acts on "the selected thread" reads state.threadId, so it follows the cursor.
  useEffect(() => {
    if (shelfRow?.kind !== "thread" || state.route === "conversation") return;
    if (shelfRow.id !== state.threadId || shelfRow.id !== state.shelfCursor) {
      dispatch({
        type: "select-shelf-row",
        rowId: shelfRow.id,
        thread: { id: shelfRow.id, projectId: shelfRow.thread.projectId },
      });
    }
  }, [dispatch, shelfRow, state.route, state.threadId, state.shelfCursor]);
  const visitTarget =
    state.route === "conversation" && threadCapabilities.threadVisitedTracking === true
      ? (rows.threads.find((thread) => thread.id === state.threadId) ?? null)
      : null;
  const visitAt = visitTarget ? threadVisitAt(visitTarget, shelfNow) : null;
  const visitWokeAt = visitAt !== visitTarget?.updatedAt ? visitAt : null;
  // Having a thread open counts as seeing it, which is what clears Done and Woke on every client.
  useEffect(() => {
    if (!visitTarget || !visitAt || !active) return;
    void client.threadManagement.lifecycle(registry, visitTarget.id, {
      type: "visit",
      at: visitAt,
    });
  }, [
    client,
    registry,
    active,
    visitTarget?.id,
    visitTarget?.latestTurn?.completedAt,
    visitWokeAt,
  ]);
  const overlays = state.overlays;
  const pushOverlay = (overlay: ShellOverlay) => dispatch({ type: "push-overlay", overlay });
  const popOverlay = useCallback(() => dispatch({ type: "pop-overlay" }), [dispatch]);
  const [unsentNotes, setUnsentNotes] = useState<UnsentNotesGuard | null>(null);
  useEffect(
    () => onUnsentNotesChange?.(unsentNotes?.summary ?? null),
    [onUnsentNotesChange, unsentNotes?.summary],
  );
  /** Opening a project or thread clears the overlays, so ask first when that would lose notes. */
  const navigate = (command: ShellCommand) => {
    if (unsentNotes) unsentNotes.confirm(() => dispatch(command));
    else dispatch(command);
  };
  const triage = useThreadTriage({
    client,
    registry,
    rows,
    state,
    dispatch,
    pushOverlay,
    popOverlay,
    threadCapabilities,
    shelfRow,
    shelfRows,
    setNotice,
  });
  const {
    undoNotice,
    undoLast,
    openShelfRow,
    togglePin,
    toggleSettle,
    threadIsSnoozed,
    changeThread,
    changeMarked,
    markedSet,
    markedThreads,
    pinMarked,
    settleMarked,
    openSnooze,
    openThreadMenu,
    moveShelfThread,
    canMoveShelfThread,
    toggleRowMark,
    markRowRange,
    activateShelfRow,
    stepOpenThread,
  } = triage;
  const selectedThread =
    // Nothing is selected on home, even though the lists behind it keep their place.
    state.route === "home"
      ? null
      : shelvesActive && state.route !== "conversation"
        ? shelfRow?.kind === "thread"
          ? shelfRow.thread
          : null
        : (rows.threads.find((thread) => thread.id === state.threadId) ?? null);
  /** Forks a thread at the end of one run and opens the fork. */
  // A thread made here can be known before the list that holds it has rendered.
  const [opening, setOpening] = useState<{
    readonly projectId: OrchestrationProjectShell["id"];
    readonly threadId: TuiThreadShell["id"];
  } | null>(null);
  useEffect(() => {
    if (!opening || !rows.threads.some((thread) => thread.id === opening.threadId)) return;
    // oxlint-disable-next-line react/set-state-in-effect -- Clears the request once it opened.
    setOpening(null);
    dispatch({ type: "open-thread", ...opening });
  }, [opening, rows.threads, dispatch]);
  const keymap = useKeymap();
  const [draft] = useState(() => makeDraftClient(client));
  // Only a server on this computer knows the folder this terminal is in.
  const launchFolder = launch && client.runLocalCommand && !attenna ? launch.folder : null;
  const folderProject = launchFolder ? projectForFolder(rows.projects, launchFolder) : null;
  const homeProject = attenna
    ? (rows.projects[0] ?? null)
    : state.homeFolder
      ? (findProjectByPath(rows.projects, state.homeFolder) ?? null)
      : (rows.projects.find((project) => project.id === state.homeProjectId) ??
        folderProject ??
        (launchFolder
          ? null
          : (rows.projects.find(
              // What was last open may have been a chat in Attenna, which is no project.
              (item) => item.id === state.projectId && !isScratchProject(item, scratchRoot),
            ) ?? null)));
  const newFolder = state.homeFolder ?? launchFolder;
  // In a conversation, "here" is its project rather than what the last new one was started in.
  const homeFolder =
    (state.route === "conversation"
      ? rows.projects.find((item) => item.id === state.projectId)?.workspaceRoot
      : undefined) ??
    homeProject?.workspaceRoot ??
    newFolder;
  const openHome = () => {
    if (state.route === "home" && state.homeFolder) {
      navigate({ type: "open-home", folder: state.homeFolder });
      return;
    }
    const projectId = selectedThread?.projectId ?? state.projectId;
    navigate({ type: "open-home", ...(projectId ? { projectId } : {}) });
  };
  /** Where each side was left, so switching back returns there. */
  const left = useRef<{
    [Side in Face]?: {
      readonly thread: typeof opening;
      readonly home: Pick<typeof state, "homeProjectId" | "homeFolder">;
    };
  }>({});
  /** The last chat started here: how many came before, and its thread once it has one. */
  const [asked, setAsked] = useState<{
    readonly count: number;
    readonly threadId: TuiThreadShell["id"] | "sending" | null;
  }>({ count: 0, threadId: null });
  const askedThread =
    asked.threadId === "sending" || asked.threadId === null ? null : asked.threadId;
  const replied = useAtomValue(
    useMemo(
      () =>
        askedThread === null
          ? NO_REPLY
          : Atom.map(client.thread(askedThread), ({ data }) =>
              Option.match(data, {
                onNone: () => false,
                onSome: (thread) =>
                  thread.messages.some(({ role, text }) => role === "assistant" && text.trim()),
              }),
            ),
      [client, askedThread],
    ),
  );
  const askedShell = rows.threads.find((thread) => thread.id === askedThread);
  const awaitingReply =
    asked.threadId === "sending" ||
    (askedThread !== null &&
      !replied &&
      (opening?.threadId === askedThread ||
        (state.route === "conversation" && state.threadId === askedThread)) &&
      !askedShell?.hasPendingApprovals &&
      !askedShell?.hasPendingUserInput &&
      !askedShell?.session?.lastError &&
      (askedShell?.latestTurn?.state ?? "running") === "running");
  const canSwitch = attenna || client.scratch !== undefined;
  const switchFace = () => {
    if (!onFaceChange) return;
    if (!canSwitch) {
      setNotice({ text: t("Attenna needs a newer version of T3 Code."), failed: true });
      return;
    }
    const swap = () => {
      left.current[face] = {
        thread:
          state.route === "conversation" && state.projectId && state.threadId
            ? { projectId: state.projectId, threadId: state.threadId }
            : null,
        home: state,
      };
      const back = left.current[otherFace(face)];
      dispatch({
        type: "open-home",
        ...(back?.home.homeProjectId ? { projectId: back.home.homeProjectId } : {}),
        ...(back?.home.homeFolder ? { folder: back.home.homeFolder } : {}),
      });
      setOpening(back?.thread ?? null);
      onFaceChange(otherFace(face));
    };
    if (unsentNotes) unsentNotes.confirm(swap);
    else swap();
  };
  const openChats = () => pushOverlay({ type: "resume" });
  const tabs = useThreadTabs({
    session: client.session,
    scope: `tabs:${client.environmentId}:${launch?.folder ?? ""}`,
    threads: rows.threads,
    openThreadId: state.route === "conversation" && !attenna ? state.threadId : null,
    onOpen: (thread) =>
      navigate({ type: "open-thread", projectId: thread.projectId, threadId: thread.id }),
    onHome: openHome,
  });
  /** The bar needs a full screen under it, so the lists keep their own layout. */
  const tabsActive =
    tabs.enabled && !attenna && (state.route === "conversation" || state.route === "home");
  const tabColor = (project: OrchestrationProjectShell | null | undefined) =>
    project ? projectColor(project, theme) : undefined;
  const showTabs = tabsActive && tabs.open.length > 0;
  const tabAction = useMemo(
    () =>
      tabs.activeId === null
        ? undefined
        : Atom.map(client.thread(tabs.activeId), ({ data }) =>
            threadAction(Option.getOrNull(data)),
          ),
    [client, tabs.activeId],
  );
  /** Closing the unsent one goes back to the conversation before it. */
  const closeCurrentTab = () => {
    if (tabs.activeId) tabs.close(tabs.activeId);
    else tabs.step(-1);
  };
  const toggleTabs = () => {
    tabs.toggle();
    setNotice({
      text: tabs.enabled ? t("Tabs off. /tabs brings them back.") : t("Tabs on."),
      failed: false,
    });
  };
  const [verbose, setVerbose] = useState(() => client.session?.preference("verbose") === "on");
  const toggleVerbose = () => {
    client.session?.savePreference("verbose", verbose ? "off" : "on");
    setVerbose(!verbose);
    setNotice({
      text: verbose
        ? t("Commands are folded. Ctrl+O shows everything.")
        : t("Commands and their output are shown."),
      failed: false,
    });
  };
  const openMachines = (link = "") => {
    if (client.machines) pushOverlay({ type: "machines", ...(link ? { link } : {}) });
    else setNotice({ text: t("This session stays on its own server."), failed: true });
  };
  const runAppCommand = ({ name, argument }: AppCommandCall) => {
    switch (name) {
      case "anacode":
      case "attenna":
        switchFace();
        return;
      case "help":
        dispatch({ type: "toggle-help" });
        return;
      case "clear":
        openHome();
        return;
      case "cd":
        pushOverlay({ type: "folder", ...(argument ? { path: argument } : {}) });
        return;
      case "close":
        closeCurrentTab();
        return;
      case "tabs":
        toggleTabs();
        return;
      case "verbose":
        toggleVerbose();
        return;
      case "resume":
        pushOverlay({ type: "resume", ...(argument ? { query: argument } : {}) });
        return;
      case "threads":
        navigate({ type: "browse-threads" });
        return;
      case "status":
        pushOverlay({
          type: "status",
          threadId: state.route === "conversation" ? state.threadId : null,
        });
        return;
      case "usage":
      case "cost":
        pushOverlay({ type: "usage", view: name === "cost" ? "cost" : "limits" });
        return;
      case "update":
        void lookForUpdate();
        return;
      case "cursor":
        pushOverlay({ type: "cursor" });
        return;
      case "animation":
        pushOverlay({ type: "light" });
        return;
      case "machine":
        openMachines(argument);
        return;
      case "language":
        pushOverlay({ type: "language" });
        return;
      case "theme":
        pushOverlay({ type: "theme" });
        return;
      case "transparent":
        toggleClear();
        return;
      case "config":
        pushOverlay({ type: "settings" });
        return;
      case "exit":
        onExit?.();
        return;
      case "rewind":
        pushOverlay({ type: "restore" });
        return;
      case "diff":
        pushOverlay({ type: "diff" });
        return;
      case "git":
        keymap.run("git.open");
        return;
      case "fork": {
        const runId = selectedThread?.latestTurn?.turnId;
        if (selectedThread && runId && selectedThread.latestTurn?.state !== "running")
          void forkThread(selectedThread, runId);
        else setNotice({ text: t("There is no finished answer to fork from yet."), failed: true });
        return;
      }
      case "rename":
        if (!selectedThread) return;
        if (!argument) pushOverlay({ type: "rename", threadId: selectedThread.id });
        else
          void client.threadManagement
            .rename(registry, selectedThread.id, argument)
            .then((renamed) =>
              setNotice(
                renamed
                  ? { text: t`Renamed to "${argument}"`, failed: false }
                  : { text: t("The conversation was not renamed."), failed: true },
              ),
            );
        return;
      case "copy": {
        const thread = selectedThread
          ? Option.getOrNull(registry.get(client.thread(selectedThread.id)).data)
          : null;
        const answer = thread?.messages.findLast(
          (message) => message.role === "assistant" && message.text.trim() !== "",
        );
        if (answer) copy(answer.text);
        else setNotice({ text: t("There is no answer to copy yet."), failed: true });
      }
    }
  };
  const homeChoices = useRef(launch?.open ? undefined : launch);
  /** Applied once, however often home is opened again. */
  const takeChoices = useCallback(() => {
    const choices = homeChoices.current;
    homeChoices.current = undefined;
    return choices;
  }, []);
  const windowTitle =
    state.route === "conversation" && selectedThread
      ? `${FACES[face].name} | ${truncateEnd(inlineTerminalText(selectedThread.title), 40)}`
      : FACES[face].name;
  useEffect(() => {
    renderer.setTerminalTitle(windowTitle);
  }, [renderer, windowTitle]);
  const openThreadId = state.route === "conversation" ? selectedThread?.id : undefined;
  const openTitle = selectedThread?.title;
  useEffect(() => {
    onConversationChange?.(
      openThreadId && openTitle !== undefined
        ? { threadId: openThreadId, title: openTitle, theme, face }
        : null,
    );
  }, [onConversationChange, openThreadId, openTitle, theme, face]);
  // The command line's conversation opens once the server has listed them.
  const launchPending = useRef(launch?.open ? launch : null);
  useEffect(() => {
    const pending = launchPending.current;
    if (!pending?.open || snapshot === null) return;
    launchPending.current = null;
    const query = pending.open.type === "resume" ? pending.open.query.trim() : "";
    const thread =
      pending.open.type === "continue"
        ? resumableThreads(rows.threads).find((item) => item.projectId === homeProject?.id)
        : namedThread(rows.threads, query);
    if (thread) {
      dispatch({ type: "open-thread", projectId: thread.projectId, threadId: thread.id });
      void applyLaunchChoices(client, registry, thread.id, pending).then((problem) => {
        if (problem) setNotice({ text: problem, failed: true });
        else if (pending.prompt) void client.actions.send(registry, thread.id);
      });
    } else if (pending.open.type === "resume")
      pushOverlay({ type: "resume", ...(query ? { query } : {}) });
    else
      setNotice({
        text: attenna
          ? t("There is no conversation to continue.")
          : t("There is no conversation to continue in this folder."),
        failed: true,
      });
  });
  const forkThread = async (thread: TuiThreadShell, runId: string) => {
    const forked = await client.forkThreadFromRun?.(registry, {
      sourceThreadId: thread.id,
      runId,
      title: `${thread.title} fork`,
    });
    if (forked) setOpening({ projectId: thread.projectId, threadId: forked });
    else setNotice({ text: t("The fork was not created."), failed: true });
  };
  const toggleSidebarLayout = () => {
    const layout = shelvesLayout ? "tree" : "shelves";
    client.session?.saveSidebarLayout(layout);
    dispatch({ type: "set-sidebar-layout", layout });
  };
  useEffect(() => {
    if (state.sidebarView === "archived") client.refreshArchivedThreads(registry);
  }, [state.sidebarView, client, registry]);
  const openPullRequest = () => {
    if (!selectedThread) return;
    const cwd =
      selectedThread.worktreePath ??
      rows.projects.find((project) => project.id === selectedThread.projectId)?.workspaceRoot;
    if (cwd) pushOverlay({ type: "pull-request", cwd, branch: selectedThread.branch });
  };
  const closePalette = useCallback(() => {
    setPaletteSearchQuery("");
    popOverlay();
  }, [popOverlay]);
  const togglePalette = () => {
    setPaletteSearchQuery("");
    if (topOverlay(state)?.type === "palette") popOverlay();
    else pushOverlay({ type: "palette" });
  };
  const { updates } = client;
  useEffect(() => {
    if (!updates) return;
    const say = (text: string) => setNotice({ text, failed: false, holdMs: UPDATE_NOTICE_MS });
    if (updates.updatedTo) say(t`Updated to version ${updates.updatedTo}.`);
    updates.check(registry).then(
      ({ mode, ready }) => {
        if (!ready) return;
        say(
          mode === "auto"
            ? t`Version ${ready} is ready. It installs the next time you start.`
            : t`Version ${ready} is out. Type /update to install it.`,
        );
      },
      // Offline, most often. The next start looks again.
      () => undefined,
    );
  }, [updates, registry, setNotice]);
  const lookForUpdate = async () => {
    if (!updates) return;
    setNotice({ text: t("Looking for a new version..."), failed: false, holdMs: UPDATE_NOTICE_MS });
    try {
      const { mode, ready } = await updates.check(registry, true);
      if (ready) await updates.accept();
      setNotice({
        text: ready
          ? t`Version ${ready} is ready. It installs the next time you start.`
          : mode === null
            ? t("This copy is updated with Git, not by itself.")
            : t`You have the newest version, ${TUI_VERSION}.`,
        failed: false,
        holdMs: UPDATE_NOTICE_MS,
      });
    } catch {
      setNotice({ text: t("Could not reach GitHub. Try again later."), failed: true });
    }
  };
  const toggleClear = () => {
    saveClear(!clear);
    setNotice({
      text: clear ? t("Solid background.") : t("Transparent background."),
      failed: false,
    });
  };
  const toggleSounds = () => {
    const enabled = !soundsEnabled;
    setSoundsEnabled(enabled);
    client.session?.saveSoundsEnabled(enabled);
    setNotice({ text: enabled ? t("Sounds on.") : t("Sounds off."), failed: false });
    if (enabled) audio.current?.play("completion", face);
    else audio.current?.stop();
  };
  const updateFavorites = (
    update: (favorites: readonly FavoriteModel[]) => readonly FavoriteModel[],
  ) => {
    // Start from the saved list so a change cannot undo one made in another TUI.
    const next = update(client.session?.favoriteModels() ?? favoriteModels);
    setFavoriteModels(next);
    client.session?.saveFavoriteModels(next);
  };
  const browsingProjects =
    state.route === "projects" && (state.sidebarView ?? "projects") === "projects";
  /** Screens with their own message box, where the list's keys have no list to act on. */
  const inConversation = state.route === "conversation" || state.route === "home";
  const atArchivedRow = state.sidebarView === "archived" && !inConversation && selectedThread;
  const { actions: paletteActions } = useActiveActions("palette");
  useKeyLayer("app", {
    bindings: {
      "commandPalette.toggle": togglePalette,
      "help.toggle": () => dispatch({ type: "toggle-help" }),
      "face.switch": {
        enabled: onFaceChange !== undefined && canSwitch,
        title: attenna ? t("Switch to Anacode") : t("Switch to Attenna"),
        run: switchFace,
      },
      "sounds.toggle": {
        title: soundsEnabled ? t("Turn notification sounds off") : t("Turn notification sounds on"),
        run: toggleSounds,
      },
      "favorites.open": () => pushOverlay({ type: "favorite-models" }),
      "folder.choose": () => pushOverlay({ type: "folder" }),
      "light.select": { enabled: attenna, run: () => pushOverlay({ type: "light" }) },
      "language.select": () => pushOverlay({ type: "language" }),
      "theme.transparent": toggleClear,
      "cursor.select": () => pushOverlay({ type: "cursor" }),
      "machines.open": () => openMachines(),
      "theme.select": () => pushOverlay({ type: "theme" }),
      "tabs.toggle": { title: tabs.enabled ? t("Hide tabs") : t("Show tabs"), run: toggleTabs },
      "verbose.toggle": {
        title: verbose ? t("Fold commands and their output") : t("Show commands and their output"),
        run: toggleVerbose,
      },
      "sidebar.layout": {
        title: shelvesLayout ? t("Turn inbox sidebar off") : t("Turn inbox sidebar on"),
        run: toggleSidebarLayout,
      },
    },
  });
  useKeyLayer("workspace", {
    bindings: {
      "chat.new": {
        enabled: state.projectId !== null || state.route !== "home",
        run: openHome,
      },
      "chat.newWithOptions": {
        enabled: state.projectId !== null,
        run: () => dispatch({ type: "new-thread" }),
      },
      "thread.resume": () => runAppCommand({ name: "resume", argument: "" }),
      "status.show": () => runAppCommand({ name: "status", argument: "" }),
      "usage.show": () => runAppCommand({ name: "usage", argument: "" }),
      "project.new": () => dispatch({ type: "new-project" }),
      "settings.open": () => pushOverlay({ type: "settings" }),
      "thread.manage": {
        enabled: selectedThread !== null,
        title: selectedThread ? t`Manage ${selectedThread.title}` : t("Manage thread"),
        run: () => {
          if (!selectedThread) return;
          if (shelvesActive) openThreadMenu(selectedThread);
          else pushOverlay({ type: "manage", threadId: selectedThread.id });
        },
      },
      "thread.undo": {
        enabled: undoNotice !== null,
        run: undoLast,
      },
      ...(shelvesActive
        ? {
            "thread.pin": {
              enabled:
                (selectedThread !== null || markedThreads.length > 0) &&
                threadCapabilities.threadPinning === true,
              run: () => {
                if (markedThreads.length > 0) pinMarked();
                else if (selectedThread) void togglePin(selectedThread);
              },
            },
            "thread.settle": {
              enabled:
                (selectedThread !== null || markedThreads.length > 0) &&
                threadCapabilities.threadSettlement === true,
              label:
                markedThreads.length > 0
                  ? markedThreads.every((thread) => thread.settledOverride === "settled")
                    ? t`Un-settle ${markedThreads.length}`
                    : t`Settle ${markedThreads.length}`
                  : selectedThread?.settledOverride === "settled"
                    ? t("Un-settle")
                    : t("Settle"),
              run: () => {
                if (markedThreads.length > 0) settleMarked();
                else if (selectedThread) toggleSettle(selectedThread);
              },
            },
            "thread.snooze": {
              enabled:
                (selectedThread !== null || markedThreads.length > 0) &&
                threadCapabilities.threadSnooze === true,
              label:
                markedThreads.length > 0
                  ? `${markedThreads.every(threadIsSnoozed) ? t("Wake") : t("Snooze")} ${markedThreads.length}`
                  : selectedThread && threadIsSnoozed(selectedThread)
                    ? t("Wake")
                    : t("Snooze"),
              run: () => {
                if (markedThreads.length > 0) openSnooze(markedThreads);
                else if (selectedThread) openSnooze([selectedThread]);
              },
            },
            "thread.markUnread": {
              enabled:
                (selectedThread !== null || markedThreads.length > 0) &&
                threadCapabilities.threadVisitedTracking === true,
              run: () => {
                if (markedThreads.length > 0)
                  void changeMarked(markedThreads, { type: "mark-unread" });
                else if (selectedThread)
                  void changeThread(selectedThread.id, { type: "mark-unread" });
              },
            },
            "sidebar.projectScope": {
              enabled: rows.projects.length > 0 && !inConversation,
              run: () => pushOverlay({ type: "project-scope" }),
            },
            "thread.previous": {
              enabled: shelfThreadRows.length > 0,
              run: () => stepOpenThread(-1),
            },
            "thread.next": { enabled: shelfThreadRows.length > 0, run: () => stepOpenThread(1) },
            "thread.jump": {
              enabled: shelfThreadRows.length > 0,
              run: (key) => {
                const row = shelfThreadRows[Number(key?.name) - 1];
                if (row) openShelfRow(row);
              },
            },
          }
        : {}),
      ...(showTabs
        ? {
            "tabs.close": closeCurrentTab,
          }
        : {}),
      // With nowhere to go in the bar, the same keys still walk the inbox.
      ...(showTabs && tabs.open.some((thread) => thread.id !== tabs.activeId)
        ? {
            "thread.previous": () => tabs.step(-1),
            "thread.next": () => tabs.step(1),
            "thread.jump": (key?: KeyEvent) => tabs.show(tabs.open[Number(key?.name) - 1]?.id),
          }
        : {}),
      "tabs.new": {
        enabled: tabsActive && state.route !== "home",
        run: openHome,
      },
      "tabs.reopen": { enabled: tabsActive && tabs.canReopen, run: tabs.reopen },
      "diff.toggle": {
        enabled: selectedThread !== null,
        run: () => pushOverlay({ type: "diff" }),
      },
      "pullRequests.show": {
        enabled: selectedThread !== null,
        run: () => {
          if (selectedThread) pushOverlay({ type: "pull-requests", threadId: selectedThread.id });
        },
      },
      "thread.fork": {
        enabled:
          Boolean(client.forkThreadFromRun) &&
          selectedThread?.latestTurn != null &&
          selectedThread.latestTurn.state !== "running",
        run: async () => {
          const runId = selectedThread?.latestTurn?.turnId;
          if (runId && selectedThread) await forkThread(selectedThread, runId);
        },
      },
      "git.open": {
        enabled: selectedThread !== null,
        run: () => {
          if (!selectedThread) return;
          const cwd =
            selectedThread.worktreePath ??
            rows.projects.find((project) => project.id === selectedThread.projectId)?.workspaceRoot;
          if (cwd)
            pushOverlay({
              type: "git",
              cwd,
              threadId: selectedThread.id,
              projectId: selectedThread.projectId,
            });
        },
      },
      "pullRequest.open": { enabled: selectedThread !== null, run: openPullRequest },
      "checkpoint.restore": {
        enabled: selectedThread !== null,
        run: () => pushOverlay({ type: "restore" }),
      },
      // The inbox has one detour to Archived, and sidebar.toggle is it.
      ...(shelvesLayout
        ? {}
        : {
            "sidebar.showArchived": {
              enabled: state.route !== "home",
              run: () => dispatch({ type: "set-sidebar-view", view: "archived" }),
            },
          }),
      "sidebar.toggle":
        state.route === "home"
          ? { title: t("Browse all threads"), run: () => navigate({ type: "browse-threads" }) }
          : {
              ...(shelvesLayout
                ? { label: state.sidebarView === "archived" ? t("Threads") : t("Archived") }
                : {}),
              title: shelvesLayout
                ? state.sidebarView === "archived"
                  ? t("Show threads in sidebar")
                  : t("Show archived in sidebar")
                : t`Show ${nextSidebarView(state.sidebarView)} in sidebar`,
              run: () => dispatch({ type: "toggle-sidebar-view" }),
            },
      "sidebar.toggleSubagents": {
        enabled: state.route !== "home",
        label: state.showSubagents ? t("Hide subagents") : t("Show subagents"),
        title: state.showSubagents
          ? t("Hide subagents in sidebar")
          : t("Show subagents in sidebar"),
        run: () => dispatch({ type: "toggle-subagents" }),
      },
      "connection.retry": () => {
        if (state.sidebarView === "archived" && !inConversation)
          client.refreshArchivedThreads(registry);
        else void client.retry(registry);
      },
    },
  });
  const moveSelection = (offset: number, wrap = false) => {
    if (!shelvesActive) {
      dispatch({ type: "move", offset, wrap });
      return;
    }
    if (shelfRows.length === 0) return;
    const next = wrap
      ? (shelfCursor + offset + shelfRows.length) % shelfRows.length
      : Math.max(0, Math.min(shelfRows.length - 1, shelfCursor + offset));
    const row = shelfRows[next]!;
    dispatch({
      type: "select-shelf-row",
      rowId: row.id,
      ...(row.kind === "thread" ? { thread: { id: row.id, projectId: row.thread.projectId } } : {}),
    });
  };
  /** Shift+arrows: selects the row the cursor leaves and the one it lands on. */
  const extendMarks = (offset: number) => {
    const target = shelfRows[Math.max(0, Math.min(shelfRows.length - 1, shelfCursor + offset))];
    if (target?.kind === "thread" && shelfRow?.kind === "thread") {
      markRowRange(target.id, state.markAnchor ?? shelfRow.id);
    }
    moveSelection(offset);
  };
  useKeyLayer("listFilter", {
    active: filtering && !inConversation,
    typing: true,
    bindings: {
      "listFilter.up": () => moveSelection(-1),
      "listFilter.down": () => moveSelection(1),
      "listFilter.apply": () => setFiltering(false),
      "listFilter.close": () => {
        setFiltering(false);
        dispatch({ type: "set-filter", filter: undefined });
      },
    },
  });
  // Keys that act on a row are only offered while there is a row to act on.
  const hasRows =
    !inConversation &&
    (shelvesActive
      ? shelfRows.length > 0
      : browsingProjects
        ? rows.projects.length > 0
        : rows.threads.some(
            (thread) =>
              Boolean(thread.archivedAt) === (state.sidebarView === "archived") &&
              ((state.sidebarView ?? "projects") !== "projects" ||
                thread.projectId === state.projectId),
          ));
  useKeyLayer("navigation", {
    active: !inConversation,
    context: browsingProjects ? t("Projects") : t("Threads"),
    bindings: {
      "list.up": { enabled: hasRows, run: () => moveSelection(-1) },
      "list.down": { enabled: hasRows, run: () => moveSelection(1) },
      "list.next": { enabled: hasRows, run: () => moveSelection(1, true) },
      "list.previous": { enabled: hasRows, run: () => moveSelection(-1, true) },
      "list.open": {
        enabled: hasRows,
        label: atArchivedRow ? t("Manage") : t("Open"),
        run: () => {
          if (shelvesActive) {
            if (shelfRow) activateShelfRow(shelfRow);
          } else if (atArchivedRow) pushOverlay({ type: "manage", threadId: atArchivedRow.id });
          else dispatch({ type: "activate" });
        },
      },
      "list.back": {
        enabled:
          launch !== undefined ||
          Boolean(state.subagentsOf) ||
          Boolean(state.filter) ||
          markedThreads.length > 0 ||
          (shelvesLayout && state.sidebarView === "archived") ||
          (!browsingProjects && state.sidebarView !== "recent" && state.sidebarView !== "archived"),
        label: state.subagentsOf
          ? t("Parent")
          : markedThreads.length > 0
            ? t("Clear selection")
            : state.filter
              ? t("Clear filter")
              : shelvesLayout
                ? t("Threads")
                : t("Projects"),
        run: () => {
          // Archived is a detour in this layout, so Esc comes back from it instead of being stuck.
          const atTop = !state.subagentsOf && !state.filter && markedThreads.length === 0;
          if (atTop && shelvesLayout && state.sidebarView === "archived")
            dispatch({ type: "toggle-sidebar-view" });
          else if (atTop && launch && (browsingProjects || state.sidebarView === "recent"))
            dispatch({ type: "open-home" });
          else dispatch({ type: "back" });
        },
      },
      "list.filter": {
        enabled: !state.subagentsOf,
        ...(shelvesActive ? { label: t("Search"), title: t("Search threads and messages") } : {}),
        run: () => {
          setFiltering(true);
          dispatch({ type: "set-filter", filter: state.filter ?? "" });
        },
      },
      "project.toggleExpanded": shelvesActive
        ? {
            enabled: shelfRow !== undefined,
            label:
              shelfRow?.kind === "thread"
                ? t("Select")
                : shelfRow?.kind === "project-scope"
                  ? t("Project")
                  : t("Expand"),
            title:
              shelfRow?.kind === "thread"
                ? t("Select this thread")
                : shelfRow?.kind === "project-scope"
                  ? t("Choose a project")
                  : t("Open or close this shelf"),
            run: () => {
              if (shelfRow?.kind === "thread") toggleRowMark(shelfRow.id);
              else if (shelfRow) activateShelfRow(shelfRow);
            },
          }
        : {
            enabled: browsingProjects && hasRows,
            run: () => dispatch({ type: "toggle-project-expanded" }),
          },
      ...(shelvesActive
        ? {
            "thread.selectUp": { enabled: hasRows, run: () => extendMarks(-1) },
            "thread.selectDown": { enabled: hasRows, run: () => extendMarks(1) },
            "thread.moveUp": { enabled: canMoveShelfThread, run: () => moveShelfThread("up") },
            "thread.moveDown": { enabled: canMoveShelfThread, run: () => moveShelfThread("down") },
          }
        : {}),
      // The GUI has no sidebar tabs, so in its layout the arrows have nothing to switch.
      ...(shelvesLayout
        ? {}
        : {
            "sidebar.previousView": () =>
              dispatch({ type: "set-sidebar-view", view: nextSidebarView(state.sidebarView, -1) }),
            "sidebar.nextView": () =>
              dispatch({ type: "set-sidebar-view", view: nextSidebarView(state.sidebarView, 1) }),
          }),
    },
  });
  const { paletteEntries, choosePaletteEntry } = usePaletteEntries({
    actions: useMemo(
      () =>
        attenna ? paletteActions.filter((action) => !CODE_ACTIONS.has(action.id)) : paletteActions,
      [attenna, paletteActions],
    ),
    rows,
    plain: attenna,
    unicode: capabilities.unicode,
    searchQuery: paletteSearchQuery,
    searchMatches: threadSearch.matches,
    dispatch: navigate,
    closePalette,
  });
  const status = connectionStatus(connection, {
    live: shell.status === "live",
    failed: Option.isSome(shell.error),
  });
  const overlayViews = overlays.flatMap((overlay, index) => {
    const isTop = index === overlays.length - 1;
    const view = renderShellOverlay(overlay, isTop, {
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
      palette: {
        entries: paletteEntries,
        search: {
          query: paletteSearchQuery,
          loading: threadSearch.loading,
          failed: threadSearch.failed,
          debounceMs: searchDebounceMs,
        },
        onSearchQueryChange: setPaletteSearchQuery,
        onChoose: choosePaletteEntry,
        onClose: closePalette,
      },
      favoriteModels,
      updateFavorites,
      pushOverlay,
      popOverlay,
      setUnsentNotes,
      focusComposer: () => setComposerFocusRequest((value) => value + 1),
      draft,
      homeFolder,
    });
    return view ? [{ ...view, key: `${index}:${overlay.type}`, visible: isTop }] : [];
  });
  const openThreadContextMenu = (
    thread: TuiThreadShell,
    position: { readonly x: number; readonly y: number },
  ) => {
    if (!active || overlays.length > 0) return;
    renderer.clearSelection();
    if (shelvesLayout) openThreadMenu(thread, position.x, position.y);
    else pushOverlay({ type: "thread-menu", threadId: thread.id, ...position });
  };
  const screenHeight = attenna ? height - ATTENNA_HEADER_HEIGHT : showTabs ? height - 1 : height;
  const recentChats = useMemo(
    () => (attenna ? resumableThreads(rows.threads) : []),
    [attenna, rows.threads],
  );
  const screens = (
    <>
      {state.route === "home" ? (
        <Home
          client={client}
          draft={draft}
          width={width}
          height={screenHeight}
          active={active && overlays.length === 0}
          project={homeProject}
          folder={snapshot === null ? null : newFolder}
          onChooseFolder={() => pushOverlay({ type: "folder" })}
          onChooseMachine={client.machines ? () => openMachines() : undefined}
          loading={snapshot === null}
          favorites={favoriteModels}
          hint={exitHint}
          takeChoices={takeChoices}
          onAsk={(sending) =>
            setAsked(({ count }) =>
              sending ? { count: count + 1, threadId: "sending" } : { count, threadId: null },
            )
          }
          onStarted={(projectId, threadId) => {
            setAsked(({ count }) => ({ count, threadId }));
            setOpening({ projectId, threadId });
          }}
          recent={recentChats}
          onOpenThread={(thread) =>
            navigate({ type: "open-thread", projectId: thread.projectId, threadId: thread.id })
          }
          onSwitch={onFaceChange && canSwitch ? switchFace : undefined}
          onProblem={(text) => setNotice({ text, failed: true })}
          onCommand={runAppCommand}
        />
      ) : null}
      {state.route === "conversation" && state.threadId !== null ? (
        <Conversation
          key={state.threadId}
          client={client}
          threadId={state.threadId}
          width={width}
          height={screenHeight}
          verbose={verbose}
          favorites={favoriteModels}
          active={active && overlays.length === 0}
          onBack={() => (attenna ? openHome() : dispatch({ type: "back" }))}
          onOpenThread={(threadId) => {
            const thread = rows.threads.find((item) => item.id === threadId);
            if (!thread) return false;
            dispatch({ type: "open-thread", projectId: thread.projectId, threadId });
            return true;
          }}
          composerFocusRequest={composerFocusRequest}
          hint={exitHint}
          onCommand={runAppCommand}
          onBrowse={() => (attenna ? openChats() : navigate({ type: "browse-threads" }))}
          onDiff={(turn) =>
            pushOverlay(turn === undefined ? { type: "diff" } : { type: "diff", turn })
          }
          onRewind={(messageId) => pushOverlay({ type: "restore", messageId })}
          {...(client.forkThreadFromRun
            ? {
                onFork: (runId: string) => {
                  const thread = rows.threads.find((item) => item.id === state.threadId);
                  if (thread) void forkThread(thread, runId);
                },
              }
            : {})}
          onPlan={() => pushOverlay({ type: "plan", threadId: state.threadId! })}
          onPullRequests={() => pushOverlay({ type: "pull-requests", threadId: state.threadId! })}
          onUsage={() => pushOverlay({ type: "usage", view: "limits" })}
          onGit={() => keymap.run("git.open")}
          onBranches={(cwd) =>
            pushOverlay({ type: "git-branches", cwd, threadId: state.threadId! })
          }
          {...(onTerminalFocusChange ? { onTerminalFocusChange } : {})}
        />
      ) : null}
    </>
  );
  return (
    <ActivityClockProvider>
      <QueuedMessages client={client} />
      <AppShellView
        onProjectContextMenu={(projectId, position) => {
          if (!active || overlays.length > 0) return;
          renderer.clearSelection();
          pushOverlay({ type: "project-menu", projectId, ...position });
        }}
        onThreadContextMenu={openThreadContextMenu}
        onToggleSidebarView={() => dispatch({ type: "toggle-sidebar-view" })}
        environmentId={client.environmentId}
        live={live}
        shelves={
          shelvesActive
            ? {
                rows: shelfRows,
                cursor: shelfCursor,
                marked: markedSet,
                scopeTitle:
                  rows.projects.find((project) => project.id === state.projectScope)?.title ?? null,
                onActivate: activateShelfRow,
                onSearch: () => {
                  setFiltering(true);
                  dispatch({ type: "set-filter", filter: state.filter ?? "" });
                },
                onChooseScope: () => pushOverlay({ type: "project-scope" }),
              }
            : null
        }
        state={state}
        label={client.label}
        status={status}
        projects={rows.projects}
        threads={rows.threads.filter(
          (thread) => Boolean(thread.archivedAt) === (state.sidebarView === "archived"),
        )}
        archivedStatus={archived.status}
        loaded={snapshot !== null}
        error={Option.isSome(shell.error) || connection.phase === "blocked"}
        width={width}
        height={height}
        notice={
          sessionError
            ? { text: sessionError, failed: true }
            : exitHint && (!inConversation || overlays.length > 0)
              ? { text: exitHint, failed: false }
              : (undoNotice ?? notice)
        }
        overlays={overlayViews}
        behindDialog={!active && !capabilities.color}
        filtering={filtering}
        onFilterChange={(filter) => dispatch({ type: "set-filter", filter })}
        onOpenArchived={() => dispatch({ type: "set-sidebar-view", view: "archived" })}
        onOpenPalette={togglePalette}
        {...(selectedThread
          ? {
              onManageThread: () => pushOverlay({ type: "manage", threadId: selectedThread.id }),
            }
          : {})}
        onOpenProject={(projectId) => navigate({ type: "open-project", projectId })}
        onOpenThread={(projectId, threadId) => {
          const thread = rows.threads.find((item) => item.id === threadId);
          if (thread?.archivedAt) pushOverlay({ type: "manage", threadId });
          else navigate({ type: "open-thread", projectId, threadId });
        }}
        onNewProject={() => dispatch({ type: "new-project" })}
        onNewThread={openHome}
      >
        {showTabs ? (
          <ThreadTabBar
            tabs={[
              ...tabs.open.map((thread) => ({
                id: thread.id,
                title: thread.title,
                status: resolveShelfStatus(thread, shelfNow, live),
                color: tabColor(rows.projects.find((item) => item.id === thread.projectId)),
              })),
              ...(state.route === "home"
                ? [
                    {
                      id: NEW_TAB,
                      title: t("New conversation"),
                      status: "none" as const,
                      color: tabColor(homeProject),
                    },
                  ]
                : []),
            ]}
            activeId={tabs.activeId ?? NEW_TAB}
            action={tabAction}
            width={width}
            onSelect={(id) => {
              if (id !== NEW_TAB) tabs.show(ThreadId.make(id));
            }}
            onClose={(id) => (id === NEW_TAB ? tabs.step(-1) : tabs.close(ThreadId.make(id)))}
            onMove={(id, index) => tabs.move(ThreadId.make(id), index)}
            onNew={openHome}
            onMenu={(id, position) => {
              const thread = tabs.open.find((item) => item.id === id);
              if (thread) openThreadContextMenu(thread, position);
            }}
          />
        ) : null}
        {attenna && (state.route === "home" || state.route === "conversation") ? (
          <AttennaScreen
            width={width}
            height={height}
            title={state.route === "conversation" ? (selectedThread?.title ?? "") : null}
            asked={asked.count}
            waiting={awaitingReply}
            onNew={() => {
              if (active && overlays.length === 0) openHome();
            }}
            onChats={() => {
              if (active && overlays.length === 0) openChats();
            }}
            onSwitch={() => {
              if (active && overlays.length === 0) switchFace();
            }}
          >
            {screens}
          </AttennaScreen>
        ) : (
          screens
        )}
      </AppShellView>
    </ActivityClockProvider>
  );
}
