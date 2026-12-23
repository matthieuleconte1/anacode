import { useAtomValue, RegistryContext } from "@effect/atom-react";
import { decodePasteBytes, type BoxRenderable } from "@opentui/core";
import { usePaste, useRenderer, useTerminalDimensions } from "@opentui/react";
import { ThreadId, type MessageId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useCallback, useMemo, useState, useContext, useEffect, useRef } from "react";

import {
  AgentOutputOverlay,
  AgentSwarmPanel,
  agentOutputLines,
  orderSwarmAgents,
} from "./AgentSwarm.tsx";
import { Composer } from "./composer/Composer.tsx";
import { composerSize } from "./composer/composerSize.ts";
import {
  BackgroundWorkRow,
  backgroundWorkHeight,
  hasBackgroundDetails,
} from "./conversation/BackgroundWorkRow.tsx";
import { backgroundWork } from "../features/chat/backgroundWork.ts";
import { BACKGROUND_WORK_STOP_RETRY_AFTER_MS } from "@t3tools/client-runtime/state/thread-execution";
import * as Effect from "effect/Effect";
import { NoticeRow } from "./conversation/NoticeRow.tsx";
import { RequestDock } from "./conversation/RequestDock.tsx";
import { secretFormHeight } from "./conversation/SecretRequestForm.tsx";
import { PROMPT_RAIL_WIDTH, PromptRail } from "./conversation/PromptRail.tsx";
import { FooterRow } from "./conversation/FooterRow.tsx";
import { connectionStatus } from "../features/chat/connectionStatus.ts";
import { CARD_MINIMUM, SESSION_PANEL_WIDTH, SessionPanel } from "./conversation/SessionPanel.tsx";
import { useTranscript, type TranscriptAnchor } from "./conversation/useTranscript.ts";
import type { TuiClient } from "../connection/clientRuntime.ts";
import type { TuiAgent } from "../connection/models.ts";
import { promptCheckpoint } from "../features/chat/checkpointRestore.ts";
import type { AppCommandCall } from "../features/chat/appCommands.ts";
import {
  STOPPING_NOTICE,
  approvalDetail,
  approvalOptions,
  approvalStripFits,
} from "../features/chat/interactions.ts";
import { sideChatLabel, sideChatProblem } from "../features/chat/sideChat.ts";
import { parseSideChatCommand } from "@t3tools/shared/composerTrigger";
import { threadActivityPhase } from "../features/chat/threadActivity.ts";
import { pastedImagePaths } from "../features/chat/imageAttachments.ts";
import { suggestedReplies as parseSuggestedReplies } from "../features/chat/suggestedReplies.ts";
import { ConversationText } from "../ui/ShellCommandText.tsx";
import { calculateSessionLayout, conversationRows, requestPanelHeight } from "../ui/layout.ts";
import { EmptyState, ErrorState, LoadingState } from "../ui/StateMessage.tsx";
import { Stack, Text } from "../ui/primitives.tsx";
import { Panel } from "../ui/Panel.tsx";
import { inlineTerminalText, wrapTerminalLines } from "../ui/textLayout.ts";
import { displayPath } from "../ui/displayPath.ts";
import { formatContextUsage } from "../features/chat/contextUsage.ts";
import { useOutputVim } from "./useOutputVim.ts";
import { useOutputLinkMenu } from "../ui/OutputLinkMenu.tsx";
import { NavigationContextMenu } from "./ThreadContextMenu.tsx";
import type { TranscriptImage } from "../features/chat/transcriptImages.ts";
import { ImageViewer, TranscriptImages } from "./conversation/TranscriptImages.tsx";
import { ScrollToEnd } from "./conversation/ScrollToEnd.tsx";
import { ThreadTerminal } from "./ThreadTerminal.tsx";
import { useKeyLayer } from "../ui/keymap.ts";
import { isLocalFile, openLocalFile } from "../platform/localFiles.ts";
import { copyText } from "../platform/clipboard.ts";
import { plainThreadAction } from "../features/chat/threadAction.ts";
import { AnswerActions, FileCardRow } from "./attenna/AnswerParts.tsx";
import type { DiffStart } from "../features/chat/workspaceActions.ts";
import { useWorkspaceMenu } from "./conversation/useWorkspaceMenu.tsx";
import { useUi } from "../ui/context.tsx";
import {
  availableModelChoices,
  favoriteChoicesFirst,
  type FavoriteModel,
} from "../features/chat/providerChoices.ts";
import { t } from "../ui/language.ts";

/** Whether an answer's files can be looked at from here. Stable, because every line depends on it. */
const LOCAL_FILES = { exists: isLocalFile };
const NO_FILES = {};
const NO_FAVORITES: readonly FavoriteModel[] = [];

/** Rounded, because layout follows it and a pixel's difference between resizes means nothing. */
function cellAspectOf({
  resolution,
  terminalWidth,
  terminalHeight,
}: Pick<ReturnType<typeof useRenderer>, "resolution" | "terminalWidth" | "terminalHeight">) {
  if (!resolution?.width || !resolution.height) return 2;
  const aspect = resolution.height / terminalHeight / (resolution.width / terminalWidth);
  return Number.isFinite(aspect) && aspect > 0 ? Math.round(aspect * 20) / 20 : 2;
}

export function Conversation({
  client,
  threadId,
  width: screenWidth,
  height: screenHeight,
  active,
  onBack,
  onOpenThread,
  onDiff,
  onRewind,
  onFork,
  onPlan,
  onPullRequests,
  onUsage,
  onGit,
  onBranches,
  composerFocusRequest = 0,
  verbose = false,
  favorites = NO_FAVORITES,
  hint = null,
  onCommand,
  onBrowse,
  onTerminalFocusChange,
}: {
  readonly client: TuiClient;
  readonly threadId: ThreadId;
  readonly width: number;
  readonly height: number;
  readonly active: boolean;
  readonly onBack: () => void;
  /** Opens another thread in this environment; false when it is not known yet. */
  readonly onOpenThread?: (threadId: ThreadId) => boolean;
  readonly composerFocusRequest?: number;
  /** Shows every command with its output instead of one line for a run of them. */
  readonly verbose?: boolean;
  /** Offered first when choosing a model. */
  readonly favorites?: readonly FavoriteModel[];
  /** `turn` opens the diff on that checkpoint. */
  readonly onDiff?: (turn?: DiffStart) => void;
  /** Opens the rewind confirmation for this prompt. */
  readonly onRewind?: (messageId: MessageId) => void;
  /** Forks the thread at the end of this run; absent when the environment cannot fork. */
  readonly onFork?: (runId: string) => void;
  readonly onPlan?: () => void;
  readonly onPullRequests?: () => void;
  readonly onUsage?: () => void;
  readonly onGit?: () => void;
  readonly onBranches?: (cwd: string) => void;
  /** Something the shell needs to say right now, such as how to confirm leaving. */
  readonly hint?: string | null;
  /** Slash commands that are not about this conversation's own view. */
  readonly onCommand?: (command: AppCommandCall) => void;
  readonly onBrowse?: () => void;
  readonly onTerminalFocusChange?: (focused: boolean) => void;
}) {
  const { height: terminalHeight } = useTerminalDimensions();
  const { capabilities, face } = useUi();
  const attenna = face === "attenna";
  const renderer = useRenderer();
  // Follows the terminal's width until it is opened or closed by hand.
  const [panelWanted, setPanelWanted] = useState<boolean | undefined>(undefined);
  const [panelExpanded, setPanelExpanded] = useState(
    () => client.session?.preference("panel") === "full",
  );
  const layout = calculateSessionLayout(screenWidth, screenHeight, {
    width: SESSION_PANEL_WIDTH,
    wanted: attenna ? false : panelWanted,
    expanded: panelExpanded,
  });
  const togglePanel = () => setPanelWanted(layout.panel === null);
  const expandPanel = () => {
    // A hidden panel has nothing to shrink, so asking for it always shows all of it.
    const expanded = layout.panel !== "full";
    setPanelWanted(true);
    setPanelExpanded(expanded);
    client.session?.savePreference("panel", expanded ? "full" : "card");
  };
  const { contentWidth: areaWidth, columnWidth: width, columnLeft, contentHeight: height } = layout;
  const state = useAtomValue(client.thread(threadId));
  const shell = useAtomValue(client.shell);
  const connection = useAtomValue(client.connection);
  const interaction = useAtomValue(client.actions.state(threadId));
  const queued = interaction.queue[0];
  const registry = useContext(RegistryContext);
  const thread = Option.getOrNull(state.data);
  const parentThreadId =
    thread?.lineage?.relationshipToParent === "subagent" || thread?.lineage?.sideChat === true
      ? thread.lineage.parentThreadId
      : null;
  const threadCapabilities = useAtomValue(client.threadCapabilities);
  // A new side chat reaches the shell's thread list a render after it exists, so keep
  // trying with each render's handler until the shell knows it and opens it.
  const [sideChatToOpen, setSideChatToOpen] = useState<ThreadId | null>(null);
  const [sideChatMenuOpen, setSideChatMenuOpen] = useState(false);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Clears the request once it opened.
    if (sideChatToOpen && onOpenThread?.(sideChatToOpen)) setSideChatToOpen(null);
  }, [sideChatToOpen, onOpenThread]);
  // The provider runs its own subagents, so their threads take no messages; steer the parent.
  const readOnly =
    thread?.lineage?.relationshipToParent === "subagent" && thread.creationSource === "provider";
  // A thread always opens on its message box, so a transcript left open does not come back with it.
  const [savedView] = useState(() => {
    const view = client.session?.conversation(threadId);
    return view?.mode === "history"
      ? { ...view, showDetails: false, expandedToolGroups: [] }
      : view;
  });
  const [mode, setMode] = useState<
    "history" | "composer" | "requests" | "questions" | "secret" | "agents"
  >("composer");
  const previousComposerFocusRequest = useRef(composerFocusRequest);
  useEffect(() => {
    if (previousComposerFocusRequest.current === composerFocusRequest) return;
    previousComposerFocusRequest.current = composerFocusRequest;
    setMode("composer");
  }, [composerFocusRequest]);
  const [anchor, setAnchor] = useState<TranscriptAnchor | null>(savedView?.anchor ?? null);
  const [terminalOpen, setTerminalOpen] = useState(savedView?.terminalOpen ?? false);
  const [showDetails, setShowDetails] = useState(savedView?.showDetails ?? false);
  const [renderMarkdown, setRenderMarkdown] = useState(savedView?.renderMarkdown ?? true);
  const [viewing, setViewing] = useState<TranscriptImage | null>(null);
  const [actionTerminal, setActionTerminal] = useState<string | undefined>(undefined);
  const [showPastes, setShowPastes] = useState(false);
  const container = useRef<BoxRenderable | null>(null);
  const screen = useRef<BoxRenderable | null>(null);
  const linkMenu = useOutputLinkMenu({ active, width: areaWidth, height, container });
  const [expandedToolGroups, setExpandedToolGroups] = useState<ReadonlyMap<string, boolean>>(
    () => new Map(savedView?.expandedToolGroups),
  );
  const [agentCursor, setAgentCursor] = useState(-1);
  const [agentsExpanded, setAgentsExpanded] = useState(savedView?.agentsExpanded ?? true);
  const [agentReturnMode, setAgentReturnMode] = useState<"history" | "composer">("history");
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(
    savedView?.selectedAgentId ?? null,
  );
  const [agentOutputStart, setAgentOutputStart] = useState(0);
  const [search, setSearch] = useState<{ query: string; index: number } | null>(null);
  const [workOpen, setWorkOpen] = useState(false);
  /** The tasks a Stop was accepted for, until they end or it is worth asking again. */
  const [stoppingTasks, setStoppingTasks] = useState<readonly string[]>([]);
  const [composerMenuOpen, setComposerMenuOpen] = useState(false);
  const [composerHint, setComposerHint] = useState<string | null>(null);
  const [promptMenu, setPromptMenu] = useState<{
    readonly line: number;
    readonly messageId: MessageId;
    readonly x: number;
    readonly y: number;
  } | null>(null);
  useEffect(() => {
    client.session?.saveConversation(threadId, {
      // A restored thread focuses a waiting request itself, so this mode never needs saving.
      mode: mode === "secret" ? "history" : mode,
      anchor,
      terminalOpen,
      showDetails,
      renderMarkdown,
      agentsExpanded,
      selectedAgentId,
      expandedToolGroups: [...expandedToolGroups],
    });
  }, [
    client,
    threadId,
    mode,
    anchor,
    terminalOpen,
    showDetails,
    renderMarkdown,
    agentsExpanded,
    selectedAgentId,
    expandedToolGroups,
  ]);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- A restored or requested composer focus cannot land on a read-only thread.
    if (readOnly && mode === "composer") setMode("history");
  }, [readOnly, mode]);
  const requests = useMemo(() => thread?.requests ?? { approvals: [], userInputs: [] }, [thread]);
  const question = requests.userInputs.find(
    (request) =>
      !interaction.replies.some(
        (reply) => reply.kind === "user-input" && reply.requestId === request.requestId,
      ),
  );
  const approval = requests.approvals.find(
    (request) =>
      !interaction.replies.some(
        (reply) => reply.kind === "approval" && reply.requestId === request.requestId,
      ),
  );
  const focusedRequest = useRef<string | null>(null);
  const secretRequest = approval || question ? undefined : thread?.secretRequests?.[0];
  const requestId = approval?.requestId ?? question?.requestId ?? secretRequest?.id ?? null;
  const requestMode = approval ? "requests" : question ? "questions" : "secret";
  const agents = useMemo(() => orderSwarmAgents(thread?.agents ?? []), [thread?.agents]);
  const resolvedAgentCursor = Math.max(-1, Math.min(agentCursor, agents.length - 1));
  const selectedAgent = agents.find((agent) => agent.id === selectedAgentId) ?? null;
  useEffect(() => {
    if (!active || terminalOpen || selectedAgent) return;
    if (requestId && focusedRequest.current !== requestId) {
      focusedRequest.current = requestId;
      setMode(requestMode);
    } else if (!requestId) {
      focusedRequest.current = null;
      // oxlint-disable-next-line react/set-state-in-effect -- Return focus when a request is resolved or its response is accepted.
      if (mode === "questions" || mode === "requests" || mode === "secret") setMode("composer");
    }
  }, [active, terminalOpen, selectedAgent, requestId, requestMode, mode]);
  const selectedAgentLines = useMemo(
    () =>
      selectedAgent
        ? agentOutputLines(
            selectedAgent,
            thread?.activities ?? [],
            Math.max(1, areaWidth - 4),
            renderMarkdown,
            capabilities.unicode,
          )
        : [],
    [selectedAgent, thread?.activities, areaWidth, renderMarkdown, capabilities.unicode],
  );
  const requestCount = requests.approvals.length + requests.userInputs.length;
  const latestMessage = thread?.messages.at(-1);
  const suggestedReplies =
    requestCount === 0 &&
    latestMessage?.role === "assistant" &&
    !latestMessage.streaming &&
    thread?.latestTurn?.state !== "running"
      ? parseSuggestedReplies(latestMessage.text)
      : [];
  const activateComposer = () => {
    if (readOnly) return;
    setSearch(null);
    setAnchor(null);
    // A waiting request holds the message box's place.
    setMode(requestId ? requestMode : "composer");
  };
  const openTranscript = () => {
    setShowDetails(true);
    setExpandedToolGroups(new Map());
    setMode("history");
  };
  const closeTranscript = () => {
    vim.reset();
    setShowDetails(false);
    setExpandedToolGroups(new Map());
    activateComposer();
  };
  const togglePastes = () => {
    if (!showPastes) activateComposer();
    setShowPastes((value) => !value);
  };
  const activateAgents = (returnMode: "history" | "composer") => {
    setAgentReturnMode(returnMode);
    setAgentCursor(-1);
    setMode("agents");
  };
  // Agents with their own thread open it in full; the rest show their output in an overlay.
  const openAgent = (agent: TuiAgent) => {
    if (agent.childThreadId && onOpenThread?.(ThreadId.make(agent.childThreadId))) return;
    setSelectedAgentId(agent.id);
    setAgentOutputStart(0);
  };
  /** This thread's side chats, newest first. They never list in the sidebar, so this is the way in. */
  const sideChats = useMemo(
    () =>
      (Option.getOrNull(shell.snapshot)?.threads ?? [])
        .filter(
          (item) =>
            item.lineage?.sideChat === true &&
            item.lineage.parentThreadId === threadId &&
            !item.archivedAt,
        )
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [shell.snapshot, threadId],
  );
  const openParent = () => {
    if (parentThreadId) onOpenThread?.(parentThreadId);
  };
  usePaste((event) => {
    if (
      !active ||
      readOnly ||
      linkMenu.isOpen ||
      selectedAgent ||
      mode === "questions" ||
      mode === "requests" ||
      mode === "secret" ||
      terminalOpen ||
      search
    )
      return;
    const text = decodePasteBytes(event.bytes);
    // The composer looks for a picture on the clipboard instead.
    if (text === "") return;
    const paths = pastedImagePaths(text);
    if (!paths && !client.actions.addPaste(registry, threadId, text)) return;
    event.preventDefault();
    event.stopPropagation();
    activateComposer();
    if (paths) void client.actions.attachImages(registry, threadId, paths);
  });
  useEffect(() => {
    if (thread) client.actions.observe(registry, thread.id);
  }, [client, registry, thread]);
  // A waiting request takes the message box's place, as in opencode, until it is answered or left.
  const composerCovered = requestId !== null && mode === requestMode;
  const composerRows = useMemo(
    () =>
      composerSize({
        draft: interaction.draft,
        attachments: interaction.attachments,
        pastes: interaction.pastes,
        showPastes,
        replies: suggestedReplies.length > 0,
        width,
        roomHeight: height,
        terminalHeight,
      }),
    [
      interaction.draft,
      interaction.attachments,
      interaction.pastes,
      showPastes,
      suggestedReplies.length,
      width,
      height,
      terminalHeight,
    ],
  );
  const { editorHeight, pastePreviewHeight } = composerRows;
  const composerHeight = readOnly ? 3 : composerCovered ? 0 : composerRows.height;
  const agentPanelHeight =
    agents.length > 0 ? (agentsExpanded ? Math.min(6, agents.length + 3) : 3) : 0;
  const project = Option.getOrNull(shell.snapshot)?.projects.find(
    (item) => item.id === thread?.projectId,
  );
  const cwd = thread?.worktreePath ?? project?.workspaceRoot ?? null;
  const workspaceMenu = useWorkspaceMenu({
    client,
    threadId,
    project,
    worktreePath: thread?.worktreePath ?? null,
    screen,
    width: screenWidth,
    height: screenHeight,
    onHint: setComposerHint,
    onStarted: (terminalId) => {
      setActionTerminal(terminalId);
      setTerminalOpen(true);
    },
  });
  const requestContent = approval
    ? (approvalStripFits(approvalOptions(approval), Math.max(1, width - 4))
        ? 1
        : approvalOptions(approval).length) +
      Math.min(8, wrapTerminalLines(approvalDetail(approval, cwd), Math.max(1, width - 4)).length) +
      3
    : question
      ? question.questions.reduce((largest, item) => Math.max(largest, item.options.length), 0) + 9
      : secretRequest
        ? secretFormHeight(secretRequest, width) - 2
        : 0;
  const requestHeight =
    approval || question || secretRequest
      ? requestPanelHeight(height, composerHeight, agentPanelHeight, requestContent)
      : 0;
  const metadata = Option.getOrNull(shell.snapshot)?.threads.find((item) => item.id === threadId);
  const readsOutput =
    threadCapabilities.commandOutputStreaming === true && client.commandOutput !== undefined;
  const work = useMemo(
    () => backgroundWork(thread, metadata, readsOutput),
    [thread, metadata, readsOutput],
  );
  const workHeight = backgroundWorkHeight(
    work,
    workOpen,
    height - composerHeight - agentPanelHeight - requestHeight - 6,
  );
  const rowLayout = conversationRows({
    height,
    composer: composerHeight,
    agents: agentPanelHeight + workHeight,
    request: requestHeight,
    hasNotice: Boolean(search || interaction.error || queued),
  });
  const count = rowLayout.transcript;
  const noticeHeight = rowLayout.notice;
  const page = state.history;
  const severalPrompts = useMemo(
    () => (thread?.messages.filter((message) => message.role === "user").length ?? 0) >= 2,
    [thread?.messages],
  );
  // Like the web minimap, but only while reading back: beside the message box it is clutter.
  const showPromptRail = severalPrompts && mode === "history";
  const transcriptWidth = width - (showPromptRail ? PROMPT_RAIL_WIDTH : 0);
  const catalog = useAtomValue(client.providers);
  const modelName = useCallback(
    (instanceId: string, model: string) =>
      catalog.providers
        .find((provider) => provider.instanceId === instanceId)
        ?.models.find((candidate) => candidate.slug === model)?.name ?? model,
    [catalog.providers],
  );
  const canSwitchProvider = thread?.canSwitchProvider === true;
  const everyModel = useMemo(
    () =>
      canSwitchProvider
        ? favoriteChoicesFirst(availableModelChoices(catalog.providers), favorites)
        : undefined,
    [canSwitchProvider, catalog.providers, favorites],
  );
  const transcript = useTranscript({
    client,
    threadId,
    thread,
    page,
    width: transcriptWidth,
    count,
    expanded: showDetails,
    expandedToolGroups,
    renderMarkdown,
    unicode: capabilities.unicode,
    search,
    anchor,
    setAnchor,
    cwd,
    compact: !verbose,
    plain: attenna ? (client.runLocalCommand ? LOCAL_FILES : NO_FILES) : undefined,
    drawImages: capabilities.color && capabilities.unicode,
    cellAspect: cellAspectOf(renderer),
    viewing,
    modelName,
  });
  const {
    lines,
    matches,
    matchIndex,
    prompts,
    promptMessageIds,
    start,
    shownStart,
    linesBelow,
    scrollTo,
    pageTo,
    glideTo,
    pinTo,
    holdFor,
    images,
  } = transcript;
  const pictures = useMemo(
    () => [
      ...new Map(
        lines
          .flatMap((line) => (line.image ? [line.image.of] : (line.wants ?? [])))
          .map((image) => [image.key, image]),
      ).values(),
    ],
    [lines],
  );
  const openFile = (path: string) => {
    if (!active) return;
    void openLocalFile(path).then((opened) =>
      setComposerHint(
        opened ? t("Opening the file...") : t`This file is on ${client.label}: ${path}`,
      ),
    );
  };
  const copyAnswer = (text: string) => {
    if (!active) return;
    setComposerHint(
      copyText(renderer, text) ? t("Answer copied.") : t("Copy is not available in this terminal."),
    );
  };
  const copyCode = (code: string) => {
    if (!active) return;
    setComposerHint(
      copyText(renderer, code) ? t("Code copied.") : t("Copy is not available in this terminal."),
    );
  };
  const lastPrompt = thread?.messages.findLast((message) => message.role === "user");
  const lastAnswerId =
    !readOnly &&
    lastPrompt &&
    !lastPrompt.attachments?.length &&
    thread?.latestTurn?.state !== "running"
      ? lines.findLast((line) => line.answer)?.answer?.messageId
      : undefined;
  const askAgain = () => {
    if (!active || !lastPrompt) return;
    setAnchor(null);
    void client.actions.sendCommand(registry, threadId, lastPrompt.text);
  };
  const followOutput = () => {
    vim.reset();
    setSearch(null);
    setAnchor(null);
    glideTo(lines.length);
  };
  const noticeRowFree = noticeHeight > 0 && !interaction.error && !queued;
  const scrollToEnd =
    anchor !== null && linesBelow > 0 && !search ? (
      <ScrollToEnd width={transcriptWidth} onPress={followOutput} />
    ) : null;
  // The prompt whose turn holds the top line, counting from 1; 0 before the first prompt.
  const promptPosition = prompts.filter((index) => index <= start).length;
  const openPromptMenu = (line: number, position: { x: number; y: number }) => {
    const messageId = promptMessageIds.get(lines[line]?.id ?? "");
    if (!active || !messageId) return;
    setPromptMenu({
      line,
      messageId,
      x: position.x - (container.current?.screenX ?? 0),
      y: position.y - (container.current?.screenY ?? 0),
    });
  };
  const promptMenuCheckpoint =
    promptMenu && thread ? promptCheckpoint(thread, promptMenu.messageId) : null;
  // Checkpoint actions appear once the prompt's turn has finished and saved one.
  const promptMenuActions: { action: "jump" | "diff" | "rewind" | "fork"; label: string }[] = [
    { action: "jump", label: t("Jump to prompt") },
    ...(promptMenuCheckpoint
      ? [
          { action: "diff" as const, label: t("View this turn's changes") },
          ...(readOnly || !onRewind
            ? []
            : [{ action: "rewind" as const, label: t("Edit from here") }]),
          ...(onFork && promptMenuCheckpoint.runId
            ? [{ action: "fork" as const, label: t("Fork from here") }]
            : []),
        ]
      : []),
  ];
  const choosePromptAction = (action: (typeof promptMenuActions)[number]["action"]) => {
    if (!promptMenu) return;
    setPromptMenu(null);
    vim.reset();
    if (action === "jump") {
      setSearch(null);
      pinTo(promptMenu.line);
    } else if (action === "rewind") onRewind?.(promptMenu.messageId);
    else if (promptMenuCheckpoint) {
      if (action === "diff") onDiff?.(promptMenuCheckpoint.turn);
      else if (promptMenuCheckpoint.runId) onFork?.(promptMenuCheckpoint.runId);
    }
  };
  const vim = useOutputVim({
    lines,
    start,
    count,
    scrollTo: pinTo,
    onPaste: (text) => {
      if (readOnly) return;
      if (!client.actions.addPaste(registry, threadId, text)) {
        client.actions.setDraft(
          registry,
          threadId,
          registry.get(client.actions.state(threadId)).draft + text,
        );
      }
      activateComposer();
    },
  });
  const agentVim = useOutputVim({
    lines: selectedAgentLines,
    start: Math.max(
      0,
      Math.min(agentOutputStart, selectedAgentLines.length - Math.max(1, height - 4)),
    ),
    count: Math.max(1, height - 4),
    scrollTo: setAgentOutputStart,
    onPaste: (text) => {
      if (!client.actions.addPaste(registry, threadId, text)) {
        client.actions.setDraft(
          registry,
          threadId,
          registry.get(client.actions.state(threadId)).draft + text,
        );
      }
      setSelectedAgentId(null);
      activateComposer();
    },
  });
  const agentVisible = Math.max(1, height - 4);
  const agentMaximum = Math.max(0, selectedAgentLines.length - agentVisible);
  const cancelTurn = () => {
    void client.actions.interrupt(registry, threadId);
  };
  const toggleMarkdown = () => {
    vim.reset();
    agentVim.reset();
    setAnchor((current) => (current ? { id: current.id, line: 0 } : null));
    setAgentOutputStart(0);
    setRenderMarkdown((current) => !current);
  };
  const regionOpen = !terminalOpen && !selectedAgent;
  const editQueued = () => {
    if (client.actions.editQueued(registry, threadId)) activateComposer();
  };
  const running = thread?.latestTurn?.state === "running";
  const stopBackground = () => {
    const asked = work?.tasks.map((task) => task.taskId) ?? [];
    setStoppingTasks(asked);
    const forget = () => setStoppingTasks((current) => (current === asked ? [] : current));
    void client.actions.stopBackgroundWork(registry, threadId).then((accepted) => {
      if (accepted)
        Effect.runFork(
          Effect.sleep(BACKGROUND_WORK_STOP_RETRY_AFTER_MS).pipe(
            Effect.andThen(Effect.sync(forget)),
          ),
        );
      else forget();
    });
  };
  const canStopWork = work !== null && !running && !readOnly;
  const stoppingWork = work?.tasks.some((task) => stoppingTasks.includes(task.taskId)) ?? false;
  const interrupt = () => {
    if (readOnly || (!running && !queued) || interaction.pending === "stop") return false;
    cancelTurn();
    return true;
  };
  useKeyLayer("conversation", {
    bindings: {
      "images.open": {
        enabled: pictures.length > 0,
        run: () => {
          // The closest one above the last line on screen is most likely the one being read about.
          const read = lines.slice(0, start + count).findLast((line) => line.image ?? line.wants);
          setViewing(read?.image?.of ?? read?.wants?.at(-1) ?? pictures[0] ?? null);
        },
      },
      "thread.openPlan": {
        enabled: Boolean(thread?.proposedPlan),
        run: () => onPlan?.(),
      },
      "panel.toggle": {
        enabled: regionOpen && !attenna,
        run: togglePanel,
      },
      "panel.expand": {
        enabled: regionOpen && !attenna,
        run: expandPanel,
      },
      "workspace.open": {
        enabled: regionOpen && workspaceMenu.canOpen,
        run: () => workspaceMenu.show("open"),
      },
      "workspace.run": {
        enabled: regionOpen && workspaceMenu.scripts.length > 0,
        run: () => workspaceMenu.show("run"),
      },
      "background.details": {
        enabled: regionOpen && work !== null && hasBackgroundDetails(work),
        run: () => setWorkOpen((current) => !current),
      },
      "background.stop": {
        enabled: regionOpen && canStopWork && !stoppingWork,
        run: stopBackground,
      },
      "threads.browse": () => onBrowse?.(),
      "thread.openParent": {
        enabled:
          regionOpen && parentThreadId !== null && (mode === "history" || mode === "composer"),
        run: openParent,
      },
      "terminal.toggle": {
        enabled: Boolean(client.terminals) && !terminalOpen,
        run: () => setTerminalOpen(true),
      },
      "thread.stop": {
        enabled:
          regionOpen && !readOnly && (thread?.latestTurn?.state === "running" || Boolean(queued)),
        run: cancelTurn,
      },
      "thread.steerQueuedMessage": {
        enabled: regionOpen && Boolean(queued),
        run: () => void client.actions.flushQueue(registry, threadId, true),
      },
      "thread.editQueuedMessage": {
        enabled: regionOpen && Boolean(queued),
        run: () => {
          if (interaction.draft) return false;
          editQueued();
        },
      },
      "view.toggleMarkdown": {
        enabled:
          !terminalOpen &&
          !search &&
          !selectedAgent &&
          (mode === "history" || mode === "composer" || mode === "agents"),
        label: renderMarkdown ? t("Raw Markdown") : t("Render Markdown"),
        run: toggleMarkdown,
      },
      "composer.togglePastes": {
        enabled:
          regionOpen &&
          !search &&
          (mode === "history" || mode === "composer") &&
          interaction.pastes.length > 0,
        label: showPastes ? t("Hide pastes") : t("Show pastes"),
        run: togglePastes,
      },
    },
  });
  useKeyLayer("find", {
    active: Boolean(search) && regionOpen && mode === "history",
    typing: true,
    bindings: {
      "find.close": () => {
        scrollTo(start);
        setSearch(null);
      },
      "find.next": () => {
        if (search)
          setSearch({
            ...search,
            index: matches.length ? (matchIndex + 1) % matches.length : 0,
          });
      },
      "find.previous": () => {
        if (search)
          setSearch({
            ...search,
            index: matches.length ? (matchIndex - 1 + matches.length) % matches.length : 0,
          });
      },
    },
  });
  useKeyLayer("agentOutput", {
    active: selectedAgent !== null,
    modal: true,
    context: t("Agent output"),
    raw: (key) => {
      if (agentVim.handleKey(key)) return true;
      if (!key.ctrl && !key.meta && !key.option) agentVim.reset();
      return false;
    },
    bindings: {
      "agentOutput.close": () => {
        setSelectedAgentId(null);
        setAgentOutputStart(0);
      },
      "agentOutput.scrollUp": () => setAgentOutputStart((current) => Math.max(0, current - 1)),
      "agentOutput.scrollDown": () =>
        setAgentOutputStart((current) => Math.min(agentMaximum, current + 1)),
      "agentOutput.pageUp": () =>
        setAgentOutputStart((current) => Math.max(0, current - agentVisible)),
      "agentOutput.pageDown": () =>
        setAgentOutputStart((current) => Math.min(agentMaximum, current + agentVisible)),
      "agentOutput.top": () => setAgentOutputStart(0),
      "agentOutput.bottom": () => setAgentOutputStart(agentMaximum),
      "agentOutput.toggleMarkdown": {
        label: renderMarkdown ? t("Raw Markdown") : t("Render Markdown"),
        run: toggleMarkdown,
      },
      "agentOutput.vim": () => false,
    },
  });
  const moveAgents = (offset: number) => {
    const selectableCount = agentsExpanded ? agents.length + 1 : 1;
    const position = (resolvedAgentCursor + 1 + offset + selectableCount) % selectableCount;
    setAgentCursor(position - 1);
  };
  useKeyLayer("agents", {
    active: regionOpen && mode === "agents" && agents.length > 0,
    bindings: {
      "agents.up": () => moveAgents(-1),
      "agents.down": () => moveAgents(1),
      "agents.open": () => {
        if (resolvedAgentCursor === -1) setAgentsExpanded((current) => !current);
        else {
          const agent = agents[resolvedAgentCursor];
          if (agent) openAgent(agent);
        }
      },
      "agents.back": () => setMode(agentReturnMode),
    },
  });
  useKeyLayer("history", {
    active: regionOpen && mode === "history" && !search,
    raw: (key) => {
      if (queued && key.ctrl && key.name === "u") return false;
      if (vim.handleKey(key)) return true;
      if (!key.ctrl && !key.meta && !key.option) vim.reset();
      return false;
    },
    bindings: {
      "composer.focus": { enabled: !readOnly, run: closeTranscript },
      // A side chat belongs to its thread, so leaving it goes back there, not to the sidebar.
      "history.back":
        thread?.lineage?.sideChat === true && parentThreadId !== null
          ? { label: t("Parent"), run: openParent }
          : onBack,
      "history.nextRegion": {
        label: agents.length > 0 ? t("Agents") : t("Message"),
        run: () => {
          if (agents.length > 0) activateAgents("history");
          else activateComposer();
        },
      },
      "history.previousRegion": activateComposer,
      "thread.find": () => setSearch({ query: "", index: 0 }),
      "history.scrollUp": () => scrollTo(start - 1),
      "history.scrollDown": () => scrollTo(start + 1),
      "history.pageUp": () => pageTo(start - count),
      "history.pageDown": () => pageTo(start + count),
      "history.top": () => {
        pageTo(0);
        if (page?.hasMoreHistory && !page.loading) client.loadOlder(registry, threadId);
      },
      "history.previousPrompt": () => {
        const previous = prompts.findLast((index) => index < start);
        vim.reset();
        if (previous !== undefined) pinTo(previous);
        else if (page?.hasMoreHistory && !page.loading) client.loadOlder(registry, threadId);
      },
      "history.nextPrompt": () => {
        const next = prompts.find((index) => index > start);
        vim.reset();
        if (next !== undefined) pinTo(next);
      },
      "history.live": { enabled: anchor !== null, run: () => setAnchor(null) },
      "thread.toggleDetails": () => {
        setShowDetails((value) => !value);
        setExpandedToolGroups(new Map());
      },
      "thread.openRequests": {
        enabled: Boolean(approval || question || secretRequest),
        run: () => setMode(requestMode),
      },
      "thread.sideChats": {
        enabled: sideChats.length > 0,
        run: () => setSideChatMenuOpen(true),
      },
      "history.vimMove": () => false,
      "history.vimWord": () => false,
      "history.vimLineEdge": () => false,
      "history.vimEnds": () => false,
      "history.vimPage": () => false,
      "history.select": () => false,
      "history.yank": () => false,
      "history.paste": { enabled: !readOnly, run: () => false },
      "history.openLink": () => false,
    },
  });
  const live =
    connection.phase === "connected" &&
    shell.status === "live" &&
    state.status === "live" &&
    Option.isNone(shell.error) &&
    Option.isNone(state.error);
  const phase = thread
    ? threadActivityPhase(
        client.environmentId,
        {
          ...thread,
          hasPendingApprovals:
            metadata?.hasPendingApprovals === true || requests.approvals.length > 0,
          hasPendingUserInput:
            metadata?.hasPendingUserInput === true || requests.userInputs.length > 0,
        },
        live,
      )
    : "stale";
  // An answered request stays on the server until it confirms, but it no longer needs the reader.
  const answered =
    (phase === "waiting_for_approval" || phase === "waiting_for_input") && !approval && !question;
  const shownPhase = answered ? "running" : phase;
  const timingTurn =
    phase === "completed" || (phase !== "stale" && thread?.latestTurn?.state === "running")
      ? (thread?.latestTurn ?? null)
      : null;
  const runningSince =
    phase !== "stale" &&
    (thread?.session?.status === "starting" || thread?.session?.status === "running")
      ? thread.session.updatedAt
      : null;
  const branch = thread?.branch ?? null;
  const plan = (interaction.interactionMode ?? thread?.interactionMode) === "plan";
  const footerMessage = answered
    ? t("Response sent.")
    : approval || question || secretRequest
      ? mode === requestMode
        ? ""
        : t("Esc: respond to the agent")
      : interaction.pending && interaction.pending !== "stop"
        ? t("Sending...")
        : queued?.status === "queued"
          ? t("Sends after the next tool call")
          : ((interaction.notice === STOPPING_NOTICE && thread?.latestTurn?.state !== "running"
              ? null
              : interaction.notice) ??
            (thread?.proposedPlan?.status === "active" && thread.latestTurn?.state !== "running"
              ? t("Plan ready: Ctrl+L to review")
              : ""));
  if (terminalOpen && client.terminals && cwd)
    return (
      <ThreadTerminal
        client={client}
        environmentId={client.environmentId}
        threadId={threadId}
        cwd={cwd}
        worktreePath={thread?.worktreePath ?? null}
        initialTerminalId={actionTerminal}
        active={active}
        hint={hint ?? null}
        {...(onTerminalFocusChange ? { onFocusChange: onTerminalFocusChange } : {})}
        onBack={() => {
          setActionTerminal(undefined);
          setTerminalOpen(false);
        }}
      />
    );
  const sessionPanel = (
    <SessionPanel
      thread={thread}
      project={project}
      connection={connectionStatus(connection, {
        live: shell.status === "live",
        failed: Option.isSome(shell.error),
      })}
      height={layout.panel === "card" ? count - 1 : screenHeight}
      cwd={cwd}
      branch={branch}
      machine={client.label}
      workspace={client.workspace}
      limits={catalog.providers.find(
        (provider) => provider.instanceId === thread?.modelSelection.instanceId,
      )}
      menu={workspaceMenu}
      shape={layout.panel === "card" ? "card" : layout.docked ? "docked" : "over"}
      onExpand={expandPanel}
      onReconnect={() => void client.retry(registry)}
      onOpenUsage={() => {
        if (active) onUsage?.();
      }}
      onOpenGit={() => {
        if (active) onGit?.();
      }}
      onOpenBranches={() => {
        if (active && cwd) onBranches?.(cwd);
      }}
      onOpenDiff={(start) => {
        if (active) onDiff?.(start);
      }}
      onOpenPullRequests={() => {
        if (active) onPullRequests?.();
      }}
    />
  );
  return (
    <Stack
      ref={screen}
      position="relative"
      flexDirection="row"
      width={screenWidth}
      height={screenHeight}
      overflow="hidden"
    >
      <Stack
        flexGrow={1}
        minWidth={0}
        height="100%"
        paddingX={layout.paddingX}
        paddingBottom={layout.paddingBottom}
      >
        <Stack
          ref={container}
          position="relative"
          flexDirection="column"
          width={areaWidth}
          height={height}
          overflow="hidden"
        >
          <Stack
            id="conversation-history"
            flexGrow={1}
            flexDirection="row"
            overflow="hidden"
            paddingLeft={columnLeft}
            paddingRight={areaWidth - columnLeft - width}
            onMouseScroll={(event) => {
              const direction = event.scroll?.direction;
              if (direction !== "up" && direction !== "down") return;
              const distance = Math.max(3, Math.round(Math.abs(event.scroll?.delta ?? 1)));
              vim.reset();
              scrollTo(start + (direction === "up" ? -distance : distance));
              event.preventDefault();
              event.stopPropagation();
            }}
          >
            <Stack flexGrow={1} minWidth={0} flexDirection="column" overflow="hidden">
              {!capabilities.color &&
              (composerMenuOpen || linkMenu.isOpen || selectedAgent) ? null : lines.length === 0 ? (
                state.status === "deleted" ? (
                  <EmptyState
                    title={t("This thread was deleted.")}
                    description={t("Esc returns to your threads.")}
                  />
                ) : Option.isSome(state.error) ? (
                  <ErrorState title={t("Conversation unavailable. R retries the connection.")} />
                ) : thread === null ? (
                  <LoadingState title={t("Loading conversation...")} />
                ) : (
                  <EmptyState
                    title={t("No messages in this thread.")}
                    {...(readOnly ? {} : { description: t("Write the first one below.") })}
                  />
                )
              ) : (
                lines.slice(shownStart, shownStart + count).map((line, offset) =>
                  line.file ? (
                    <FileCardRow
                      key={`${line.id}:${line.line}`}
                      file={line.file.of}
                      row={line.file.row}
                      indent={line.indent ?? 0}
                      width={transcriptWidth}
                      onOpen={openFile}
                    />
                  ) : line.answer ? (
                    <AnswerActions
                      key={`${line.id}:${line.line}`}
                      indent={line.indent ?? 0}
                      text={
                        thread?.messages.find((item) => item.id === line.answer!.messageId)?.text ??
                        ""
                      }
                      onCopy={copyAnswer}
                      onRetry={line.answer.messageId === lastAnswerId ? askAgain : undefined}
                    />
                  ) : (
                    <ConversationText
                      key={`${line.id}:${line.line}`}
                      line={line}
                      onOpenLinkMenu={linkMenu.open}
                      onCopyCode={copyCode}
                      onContextMenu={
                        line.highlight
                          ? (position) => {
                              const prompt = prompts.findLast(
                                (index) => index <= shownStart + offset,
                              );
                              if (prompt !== undefined) openPromptMenu(prompt, position);
                            }
                          : undefined
                      }
                      selection={
                        active && mode === "history" && !search && !selectedAgent
                          ? vim.range(shownStart + offset)
                          : undefined
                      }
                      search={search?.query ?? ""}
                      onToggleToolGroup={(id) => {
                        holdFor(id, !(expandedToolGroups.get(id) ?? showDetails));
                        setExpandedToolGroups((groups) => {
                          const next = new Map(groups);
                          next.set(id, !(groups.get(id) ?? showDetails));
                          return next;
                        });
                      }}
                    />
                  ),
                )
              )}
              {viewing ? null : (
                <TranscriptImages
                  lines={lines.slice(shownStart, shownStart + count)}
                  loaded={images.loaded}
                  onOpen={(image) => {
                    if (active) setViewing(image);
                  }}
                />
              )}
              {noticeRowFree ? null : scrollToEnd}
            </Stack>
            {showPromptRail &&
            lines.length > 0 &&
            (capabilities.color || !(composerMenuOpen || linkMenu.isOpen || selectedAgent)) ? (
              <PromptRail
                prompts={prompts}
                height={count}
                start={shownStart}
                count={count}
                current={promptPosition - 1}
                onJump={(line) => {
                  vim.reset();
                  setSearch(null);
                  pinTo(line);
                }}
                onMenu={openPromptMenu}
              />
            ) : null}
          </Stack>
          {agents.length > 0 ? (
            <Stack flexShrink={0} marginLeft={columnLeft} width={width}>
              <AgentSwarmPanel
                agents={agents}
                height={agentPanelHeight}
                cursor={resolvedAgentCursor}
                active={mode === "agents"}
                expanded={agentsExpanded}
                onSelect={setAgentCursor}
                onToggle={() => setAgentsExpanded((current) => !current)}
                onOpen={(agentId) => {
                  const agent = agents.find((candidate) => candidate.id === agentId);
                  if (agent) openAgent(agent);
                }}
              />
            </Stack>
          ) : null}
          <Stack
            visible={capabilities.color || !selectedAgent}
            flexDirection="column"
            flexShrink={0}
            marginLeft={columnLeft}
            width={width}
            overflow="visible"
            // The composer's dropdowns open upward over the agents panel, so this stack draws above it.
            zIndex={1}
          >
            {work ? (
              <BackgroundWorkRow
                client={client}
                work={work}
                height={workHeight}
                open={workOpen}
                stopping={stoppingWork}
                onToggle={() => {
                  if (active) setWorkOpen((current) => !current);
                }}
                onStop={
                  canStopWork
                    ? () => {
                        if (active) stopBackground();
                      }
                    : undefined
                }
                onOpenThread={(id) => {
                  if (active) onOpenThread?.(id);
                }}
              />
            ) : null}
            <NoticeRow
              height={noticeHeight}
              search={search}
              matchCount={matches.length}
              matchIndex={matchIndex}
              inputFocused={active && mode === "history" && !terminalOpen && !selectedAgent}
              onSearchInput={(query) => setSearch({ query, index: 0 })}
              error={interaction.error}
              queued={queued}
              queueLength={interaction.queue.length}
            >
              {scrollToEnd}
            </NoticeRow>
            <RequestDock
              approval={approval}
              question={question}
              secret={secretRequest}
              focused={mode === requestMode}
              active={active && !selectedAgent}
              client={client}
              threadId={threadId}
              cwd={cwd}
              width={width}
              height={requestHeight}
              onFocus={() => setMode(requestMode)}
              onBack={() => setMode("composer")}
            />
            {readOnly ? (
              <Panel id="provider-subagent-bar" height={composerHeight} flexShrink={0} width="100%">
                <Text height={1} tone="muted" wrapMode="none" truncate>
                  {t`${inlineTerminalText(thread?.modelSelection.model ?? t("Provider"))} subagent · Runs on its own; steer it from the parent thread`}
                </Text>
              </Panel>
            ) : (
              <Composer
                client={client}
                threadId={threadId}
                active={active && !linkMenu.isOpen}
                {...(everyModel ? { everyModel } : {})}
                visible={!composerCovered}
                focused={mode === "composer"}
                editorHeight={editorHeight}
                showPastes={showPastes}
                pastePreviewHeight={pastePreviewHeight}
                onTogglePastes={togglePastes}
                suggestedReplies={suggestedReplies}
                availableHeight={height - 1}
                width={width}
                onActivate={() => {
                  vim.reset();
                  activateComposer();
                }}
                onDraftChange={() => setAnchor(null)}
                onHint={setComposerHint}
                onInterrupt={interrupt}
                {...(requestId ? { onAnswer: () => setMode(requestMode) } : {})}
                {...(onRewind && (thread?.messages.length ?? 0) > 0
                  ? { onRewind: () => onCommand?.({ name: "rewind", argument: "" }) }
                  : {})}
                onScroll={(to) => {
                  if (to !== "end") pageTo(start + to * Math.max(1, count - 2));
                  else if (anchor === null) return false;
                  else {
                    setAnchor(null);
                    glideTo(lines.length);
                  }
                }}
                onOpenTranscript={openTranscript}
                onEditQueued={queued ? editQueued : undefined}
                onCommand={(command) => {
                  if (command.name === "open" || command.name === "run")
                    workspaceMenu.show(command.name);
                  else if (command.name === "sidebar") togglePanel();
                  else if (command.name === "tasks") {
                    if (work && hasBackgroundDetails(work)) setWorkOpen((current) => !current);
                    else if (!work) setComposerHint(t("Nothing is running in the background."));
                  } else if (command.name === "terminal") {
                    if (client.terminals && cwd) setTerminalOpen(true);
                    else setComposerHint(t("Terminals are not available on this server."));
                  } else onCommand?.(command);
                }}
                working={running}
                sendLabel={
                  thread?.latestTurn?.state === "running" || queued ? t("Queue") : t("Send")
                }
                onMenuChange={setComposerMenuOpen}
                {...(agents.length > 0 ? { onFocusNext: () => activateAgents("composer") } : {})}
                onSubmit={() => {
                  setAnchor(null);
                  // Read now: a suggested reply was put in the draft just before this.
                  const { draft, attachments } = registry.get(client.actions.state(threadId));
                  if (!draft.trim() && attachments.length === 0) {
                    if (queued) void client.actions.flushQueue(registry, threadId, true);
                    return;
                  }
                  // `/side` and `/btw` go to a new side chat instead of this thread.
                  if (parseSideChatCommand(draft)) {
                    void client.actions
                      .startSideChat(
                        registry,
                        threadId,
                        sideChatProblem(thread, threadCapabilities),
                      )
                      .then((sideChatId) => {
                        if (sideChatId) setSideChatToOpen(sideChatId);
                      });
                    return;
                  }
                  void client.actions.send(registry, threadId);
                }}
              />
            )}
            <FooterRow
              width={width}
              phase={shownPhase}
              tone={plan ? "highlight" : "secondary"}
              action={plainThreadAction(thread)}
              animate={active}
              timingTurn={timingTurn}
              runningSince={runningSince}
              message={hint ?? composerHint ?? footerMessage}
              messageTone={approval || question || secretRequest ? "warning" : "muted"}
              location={
                cwd && !attenna
                  ? `${displayPath(cwd)}${branch ? `:${inlineTerminalText(branch)}` : ""}`
                  : ""
              }
              detail={[
                sideChats.length > 0
                  ? t`${sideChats.length} side ${sideChats.length === 1 ? t("chat") : t("chats")}`
                  : "",
                linkMenu.notice,
                mode === "history" ? vim.status : "",
                anchor !== null && prompts.length > 0
                  ? t`Prompt ${promptPosition}/${prompts.length}`
                  : "",
                anchor !== null && linesBelow > 0 ? t`${linesBelow} below` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
              usage={
                thread?.contextUsage && !attenna ? formatContextUsage(thread.contextUsage) : null
              }
              hints={
                mode === "history"
                  ? [
                      { action: readOnly ? "history.back" : "composer.focus", label: t("close") },
                      { action: "thread.toggleDetails", label: t("details") },
                      ...(parentThreadId !== null
                        ? [{ action: "thread.openParent" as const, label: t("parent") }]
                        : []),
                    ]
                  : mode === "composer"
                    ? [
                        ...(parentThreadId !== null
                          ? [{ action: "thread.openParent" as const, label: t("parent") }]
                          : []),
                        { action: "commandPalette.toggle", label: t("commands") },
                      ]
                    : []
              }
              stopping={interaction.pending === "stop"}
              onStop={
                !readOnly && (thread?.latestTurn?.state === "running" || queued)
                  ? () => {
                      if (active) cancelTurn();
                    }
                  : undefined
              }
            />
          </Stack>
          {layout.panel === "card" && !selectedAgent && !viewing && count >= CARD_MINIMUM
            ? sessionPanel
            : null}
          {selectedAgent ? (
            <AgentOutputOverlay
              agent={selectedAgent}
              activities={thread?.activities ?? []}
              width={areaWidth}
              height={height}
              start={agentOutputStart}
              selectionAt={(row) => (active ? agentVim.range(row) : undefined)}
              status={agentVim.status}
              renderMarkdown={renderMarkdown}
              onToggleMarkdown={toggleMarkdown}
              onScroll={(next) => {
                agentVim.reset();
                setAgentOutputStart(next);
              }}
              onClose={() => {
                agentVim.reset();
                setSelectedAgentId(null);
                setAgentOutputStart(0);
              }}
              onOpenLinkMenu={linkMenu.open}
            />
          ) : null}
          {viewing ? (
            <ImageViewer
              images={pictures}
              current={viewing}
              loaded={images.loaded}
              failed={images.sizes.get(viewing.key) === null}
              width={areaWidth}
              height={height}
              onChange={setViewing}
              onClose={() => setViewing(null)}
            />
          ) : null}
          {linkMenu.element}
          {active && sideChatMenuOpen && sideChats.length > 0 ? (
            <NavigationContextMenu
              id="side-chats"
              x={2}
              y={2}
              width={areaWidth}
              height={height}
              actions={sideChats.map((item) => ({
                action: item.id,
                label: inlineTerminalText(sideChatLabel(item)),
              }))}
              onChoose={(sideChatId) => {
                setSideChatMenuOpen(false);
                onOpenThread?.(sideChatId);
              }}
              onClose={() => setSideChatMenuOpen(false)}
            />
          ) : null}
          {active && promptMenu ? (
            <NavigationContextMenu
              id="prompt-context"
              x={promptMenu.x}
              y={promptMenu.y}
              width={areaWidth}
              height={height}
              actions={promptMenuActions}
              onChoose={choosePromptAction}
              onClose={() => setPromptMenu(null)}
            />
          ) : null}
        </Stack>
      </Stack>
      {layout.panel === "full" ? sessionPanel : null}
      {workspaceMenu.element}
    </Stack>
  );
}
