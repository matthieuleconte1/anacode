import { RegistryContext, useAtomValue } from "@effect/atom-react";
import type { ScrollBoxRenderable } from "@opentui/core";
import { usePaste, useRenderer } from "@opentui/react";
import type { ThreadId } from "@t3tools/contracts";
import { getProviderOptionDescriptors } from "@t3tools/shared/model";
import * as Option from "effect/Option";
import stringWidth from "string-width";
import * as NodeProcess from "node:process";
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import { skillCompletionAt } from "../../features/chat/skillCompletion.ts";
import { completeShellWord } from "../../features/chat/shellCompletion.ts";
import { pathCompletionAt } from "../../features/chat/pathCompletion.ts";
import {
  buildComposerPromptHistoryEntries,
  stepComposerPromptHistory,
  type ComposerPromptHistoryPosition,
} from "../../features/chat/promptHistory.ts";
import { normalizeTerminalText } from "../../features/chat/terminalText.ts";
import { trailingPastedImagePaths } from "../../features/chat/imageAttachments.ts";
import { parseAppCommand, type AppCommandCall } from "../../features/chat/appCommands.ts";
import { nextComposerMode } from "../../features/chat/composerModes.ts";
import type { ModelChoice } from "../../features/chat/providerChoices.ts";
import { withClipboardImage } from "../../platform/clipboard.ts";
import { editInExternalEditor } from "../../platform/externalEditor.ts";
import { useKeyLayer } from "../../ui/keymap.ts";
import { COMPOSER_INSET, fitInlineWidths } from "../../ui/layout.ts";
import { Button } from "../../ui/Button.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { inlineTerminalText, truncateEnd } from "../../ui/textLayout.ts";
import { useThemeColor, useUi } from "../../ui/context.tsx";
import { Scanner } from "../../ui/motion.tsx";
import { barBorderCharacters } from "../../ui/Panel.tsx";
import type { ThemeToken } from "../../ui/theme.ts";
import { PromptEditor, type PromptEditorControl, type PromptSnapshot } from "../PromptEditor.tsx";
import { ComposerMenu } from "./ComposerMenu.tsx";
import { KeyHint } from "../conversation/FooterRow.tsx";
import { useShellCompletion } from "./useShellCompletion.ts";
import { useComposerChoices } from "./useComposerChoices.ts";
import { t } from "../../ui/language.ts";

const CONTROL_SEPARATOR = " · ";
/** How long the second press of a double press may take. */
const DOUBLE_PRESS_MS = 1_000;
const NO_PROMPTS: readonly { readonly id: string; readonly prompt: string }[] = [];

/** opencode's message box: a raised block with a heavy line in the mode's color down its left. */
function Frame({
  tone,
  height,
  onActivate,
  children,
}: {
  readonly tone: ThemeToken;
  readonly height: number;
  readonly onActivate: () => void;
  readonly children: ReactNode;
}) {
  const { capabilities } = useUi();
  const bar = useThemeColor(tone);
  const surface = useThemeColor("element");
  const filled = capabilities.color && capabilities.unicode;
  return (
    <Stack
      flexDirection="column"
      width="100%"
      height={height}
      onMouseDown={(event) => {
        if (event.button === 0) onActivate();
      }}
    >
      <Stack
        flexDirection="column"
        flexGrow={1}
        minHeight={0}
        width="100%"
        border={["left"]}
        customBorderChars={{
          ...barBorderCharacters,
          vertical: capabilities.unicode ? "┃" : "|",
        }}
        {...(bar ? { borderColor: bar } : {})}
      >
        {/* The line stands beside the block, so only what is inside it is filled. */}
        <Stack
          flexDirection="column"
          flexGrow={1}
          minHeight={0}
          width="100%"
          paddingLeft={2}
          paddingRight={2}
          paddingTop={1}
          {...(surface ? { backgroundColor: surface } : {})}
        >
          {children}
        </Stack>
      </Stack>
      <Stack height={1} width="100%" flexShrink={0} flexDirection="row" overflow="hidden">
        <text width={1} height={1} flexShrink={0} selectable={false} {...(bar ? { fg: bar } : {})}>
          {capabilities.unicode ? "╹" : "+"}
        </text>
        <text
          height={1}
          flexGrow={1}
          minWidth={0}
          wrapMode="none"
          selectable={false}
          {...(filled && surface ? { fg: surface } : {})}
        >
          {(filled ? "▀" : capabilities.unicode ? "─" : "-").repeat(400)}
        </text>
      </Stack>
    </Stack>
  );
}

/** Attenna's message box: a rounded line around the same rows. */
function RoundFrame({
  focused,
  width,
  height,
  onActivate,
  children,
}: {
  readonly focused: boolean;
  readonly width: number;
  readonly height: number;
  readonly onActivate: () => void;
  readonly children: ReactNode;
}) {
  const { capabilities, theme } = useUi();
  const [corners, across, side] = capabilities.unicode
    ? (["╭╮╰╯", "─", "│"] as const)
    : (["++++", "-", "|"] as const);
  const edge = (from: 0 | 2) => (
    <Text
      height={1}
      flexShrink={0}
      tone={focused ? "accent" : "border"}
      wrapMode="none"
      selectable={false}
    >
      {corners[from]! + across.repeat(Math.max(0, width - 2)) + corners[from + 1]!}
    </Text>
  );
  const wall = (
    <text
      width={1}
      flexShrink={0}
      selectable={false}
      {...(capabilities.color ? { fg: focused ? theme.accent : theme.border } : {})}
    >
      {Array.from({ length: Math.max(1, height - 2) }, () => side).join("\n")}
    </text>
  );
  return (
    <Stack
      flexDirection="column"
      width="100%"
      height={height}
      onMouseDown={(event) => {
        if (event.button === 0) onActivate();
      }}
    >
      {edge(0)}
      <Stack flexGrow={1} minHeight={0} width="100%" flexDirection="row">
        {wall}
        <Stack flexGrow={1} minWidth={0} flexDirection="column" paddingLeft={2} paddingRight={1}>
          {children}
        </Stack>
        {wall}
      </Stack>
      {edge(2)}
    </Stack>
  );
}

const MessageFrame = ({
  round,
  ...props
}: Parameters<typeof RoundFrame>[0] & Parameters<typeof Frame>[0] & { readonly round: boolean }) =>
  round ? <RoundFrame {...props} /> : <Frame {...props} />;

/** The one filled button: it sends, or stops what is running. */
function SendButton({
  stop,
  ready,
  onPress,
}: {
  readonly stop: boolean;
  readonly ready: boolean;
  readonly onPress: () => void;
}) {
  const { capabilities, theme } = useUi();
  const label = stop ? t("Stop") : t("Send");
  const lit = stop || ready;
  return (
    <Stack
      id="composer-send"
      height={1}
      width={label.length + 2}
      flexShrink={0}
      paddingX={1}
      {...(capabilities.color
        ? { backgroundColor: stop ? theme.highlight : ready ? theme.accent : theme.element }
        : {})}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        onPress();
      }}
    >
      <Text
        height={1}
        strong={lit}
        tone={lit && capabilities.color ? "selectedText" : "muted"}
        wrapMode="none"
        selectable={false}
      >
        {label}
      </Text>
    </Stack>
  );
}

function PasteAction({
  id,
  action,
  label,
  onPress,
}: {
  readonly id: string;
  readonly action: "composer.togglePastes" | "composer.editPastes";
  readonly label: string;
  readonly onPress: () => void;
}) {
  return (
    <Stack
      id={id}
      height={1}
      flexShrink={0}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        onPress();
      }}
    >
      <KeyHint action={action} label={label} />
    </Stack>
  );
}

export function Composer({
  client,
  threadId,
  where = "thread",
  folder = null,
  everyModel,
  active,
  visible = true,
  focused,
  editorHeight,
  showPastes = false,
  pastePreviewHeight = 0,
  onTogglePastes,
  suggestedReplies,
  availableHeight,
  width,
  onActivate,
  onDraftChange,
  onSubmit,
  onCommand,
  onHint,
  onAnswer,
  onInterrupt,
  onRewind,
  onScroll,
  onOpenTranscript,
  onEditQueued,
  onFocusNext,
  sendLabel,
  working = false,
  onMenuChange,
  placeholder,
}: {
  readonly client: TuiClient;
  readonly threadId: ThreadId;
  /** Home has no conversation yet, so commands about one are left out there. */
  readonly where?: "thread" | "home";
  /** Where its first message will start, when that is no project yet. */
  readonly folder?: string | null;
  /** Offers these instead of the current provider's models. */
  readonly everyModel?: readonly ModelChoice[];
  readonly active: boolean;
  /** Hidden behind a request, but still mounted so the cursor and menus keep their place. */
  readonly visible?: boolean;
  readonly focused: boolean;
  readonly editorHeight: number;
  readonly showPastes?: boolean;
  readonly pastePreviewHeight?: number;
  readonly onTogglePastes?: () => void;
  readonly suggestedReplies: readonly string[];
  readonly availableHeight: number;
  readonly width: number;
  readonly onActivate: () => void;
  readonly onDraftChange?: () => void;
  readonly onSubmit: () => void;
  /** A slash command the app answers. The draft is already cleared. */
  readonly onCommand: (command: AppCommandCall) => void;
  /** Something to say under the message box for a moment, or null when it no longer applies. */
  readonly onHint?: (hint: string | null) => void;
  /** Goes back to the request the agent is waiting on. */
  readonly onAnswer?: () => void;
  /** Returns false when there was nothing to interrupt. */
  readonly onInterrupt?: () => boolean;
  readonly onRewind?: () => void;
  /** Moves the transcript by a page, or to its end. False when there is nowhere to go. */
  readonly onScroll?: (to: -1 | 1 | "end") => boolean | void;
  readonly onOpenTranscript?: () => void;
  /** Present while a message waits in the queue. */
  readonly onEditQueued?: (() => void) | undefined;
  readonly onFocusNext?: () => void;
  readonly sendLabel: string;
  /** Whether the agent is busy, so there is something to stop. */
  readonly working?: boolean;
  /** Lets the transcript hide when a menu floats over it without a background to cover it. */
  readonly onMenuChange?: (open: boolean) => void;
  readonly placeholder?: string;
}) {
  const renderer = useRenderer();
  const { capabilities, face } = useUi();
  const attenna = face === "attenna";
  const registry = useContext(RegistryContext);
  const catalog = useAtomValue(client.providers);
  const threadState = useAtomValue(client.thread(threadId));
  const shell = useAtomValue(client.shell);
  const interaction = useAtomValue(client.actions.state(threadId));
  const pastedText = useMemo(
    () => (showPastes ? interaction.pastes.map((paste) => paste.text).join("\n\n") : ""),
    [showPastes, interaction.pastes],
  );
  const thread = Option.getOrNull(threadState.data);
  const provider = catalog.providers.find(
    (item) => item.instanceId === thread?.modelSelection.instanceId,
  );
  const cwd =
    thread?.worktreePath ??
    Option.getOrNull(shell.snapshot)?.projects.find((item) => item.id === thread?.projectId)
      ?.workspaceRoot ??
    null;
  // Shell commands only run on this computer, so the folder of this terminal is there too.
  const commandFolder = client.runLocalCommand ? (cwd ?? folder ?? NodeProcess.cwd()) : null;
  const model = provider?.models.find((item) => item.slug === thread?.modelSelection.model);
  const descriptors = getProviderOptionDescriptors({
    caps: model?.capabilities ?? {},
    selections: thread?.modelSelection.options,
  });
  const selectedBackground = useThemeColor("selection");
  const [savedComposer] = useState(() => client.session?.composer(threadId));
  const editor = useRef<PromptEditorControl | null>(null);
  const pastePreview = useRef<ScrollBoxRenderable | null>(null);
  const historyPosition = useRef<ComposerPromptHistoryPosition | null>(null);
  const recalling = useRef(false);
  const mounted = useRef(true);
  const refreshGeneration = useRef(0);
  const menuGeneration = useRef(0);
  const previousTrigger = useRef<number | null>(null);
  const [snapshot, setSnapshot] = useState<PromptSnapshot>({
    text: interaction.draft,
    cursor: interaction.draft.length,
  });
  const [focus, setFocus] = useState(0);
  const [dropdown, setDropdown] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [shellMode, setShellMode] = useState(false);
  const [shellRun, setShellRun] = useState<{
    readonly command: string;
    readonly controller: AbortController;
  } | null>(null);
  const [stash, setStash] = useState<string | null>(null);
  const armed = useRef<{ readonly key: string; readonly timer: NodeJS.Timeout } | null>(null);
  const disarm = () => {
    if (!armed.current) return;
    clearTimeout(armed.current.timer);
    armed.current = null;
    onHint?.(null);
  };
  /** True on the second press in a row. The first one says what the second will do. */
  const pressedTwice = (key: string, hint: string) => {
    if (armed.current?.key === key) {
      disarm();
      return true;
    }
    disarm();
    onHint?.(hint);
    // @effect-diagnostics-next-line globalTimers:off - Cleared by the next press or on unmount.
    armed.current = { key, timer: setTimeout(disarm, DOUBLE_PRESS_MS) };
    return false;
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (armed.current) clearTimeout(armed.current.timer);
    };
  }, []);
  const completion =
    !shellMode && snapshot.text === interaction.draft
      ? skillCompletionAt(snapshot.text, snapshot.cursor)
      : null;
  const completionKey = completion
    ? JSON.stringify([completion.start, completion.end, completion.query])
    : null;
  const pathTrigger =
    !shellMode && snapshot.text === interaction.draft
      ? pathCompletionAt(snapshot.text, snapshot.cursor)
      : null;
  const pathKey = pathTrigger
    ? JSON.stringify(["path", pathTrigger.start, pathTrigger.end, pathTrigger.query])
    : null;
  const shellCompletion = useShellCompletion(
    snapshot.text,
    snapshot.cursor,
    shellMode && !shellRun && snapshot.text === interaction.draft ? commandFolder : null,
  );
  const shellWord = shellCompletion.word;
  const shellKey = shellWord ? JSON.stringify(["shell", shellWord.start, shellWord.raw]) : null;
  const [asked, setAsked] = useState<string | null>(null);
  // Before the first letter it waits for Tab, so a finished command stays clear of it.
  const shellOpen =
    focus === 0 &&
    shellCompletion.entries.length > 0 &&
    (asked === shellKey || (shellWord?.raw !== "" && shellKey !== dismissed));
  const slashOpen = focused && focus === 0 && completion !== null && completionKey !== dismissed;
  const pathOpen = focused && focus === 0 && pathTrigger !== null && pathKey !== dismissed;
  const menu =
    active && focused
      ? (dropdown ?? (shellOpen ? "shell" : pathOpen ? "files" : slashOpen ? "skills" : null))
      : null;
  const refresh = (models: boolean) => {
    const generation = ++refreshGeneration.current;
    setRefreshing(true);
    setRefreshError(null);
    void client
      .refreshProvider(registry, threadId, models)
      .then((ok) => {
        if (mounted.current && generation === refreshGeneration.current) {
          setRefreshing(false);
          setRefreshError(ok ? null : t("Refresh unavailable; using the reported catalog."));
        }
      })
      .catch(() => {
        if (mounted.current && generation === refreshGeneration.current) {
          setRefreshing(false);
          setRefreshError(t("Catalog refresh failed."));
        }
      });
  };
  const updateSnapshot = (next: PromptSnapshot) => {
    client.session?.saveComposer(threadId, { cursor: next.cursor });
    const trigger = skillCompletionAt(next.text, next.cursor);
    if (trigger && previousTrigger.current !== trigger.start) refresh(false);
    previousTrigger.current = trigger?.start ?? null;
    setSnapshot((old) => (old.text === next.text && old.cursor === next.cursor ? old : next));
    if (next.text !== snapshot.text || next.cursor !== snapshot.cursor) setCursor(0);
  };
  const updateDraft = (value: string) => {
    if (value) disarm();
    const isRecall = recalling.current || historyPosition.current?.recalled === value;
    if (!isRecall) historyPosition.current = null;
    if (value !== registry.get(client.actions.state(threadId)).draft) onDraftChange?.();
    client.actions.setDraft(registry, threadId, value);
    if (isRecall) return;
    const dropped = trailingPastedImagePaths(value);
    if (!dropped || interaction.attachmentPending) return;
    void client.actions.attachImages(registry, threadId, dropped.paths).then((attached) => {
      if (!attached) return;
      const current = registry.get(client.actions.state(threadId));
      const droppedText = value.slice(dropped.start);
      if (!current.draft.slice(dropped.start).startsWith(droppedText)) return;
      client.actions.setDraft(
        registry,
        threadId,
        `${current.draft.slice(0, dropped.start)}${current.draft.slice(dropped.start + droppedText.length)}`,
      );
    });
  };
  const open = (id: string, index: number, search = "") => {
    menuGeneration.current += 1;
    onActivate();
    setFocus(index);
    setDismissed(pathKey ?? completionKey);
    setQuery(search);
    setCursor(0);
    setDropdown((current) => (current === id ? null : id));
    if (id === "models") refresh(true);
  };
  const close = () => {
    menuGeneration.current += 1;
    setDropdown(null);
    setDismissed(shellKey ?? pathKey ?? completionKey);
    setAsked(null);
    setFocus(0);
  };
  const editPastes = () => {
    onActivate();
    close();
    onDraftChange?.();
    const draft = client.actions.editPastes(registry, threadId);
    editor.current?.replace(draft, draft.length);
  };
  const chooseSuggestedReply = (index: number) => {
    const reply = suggestedReplies[index];
    if (!reply || interaction.pending || interaction.attachmentPending) return;
    client.actions.setDraft(registry, threadId, reply);
    onSubmit();
  };
  const earlierPrompts = useMemo(
    () =>
      dropdown === "history"
        ? buildComposerPromptHistoryEntries(thread?.messages ?? []).toReversed()
        : NO_PROMPTS,
    [dropdown, thread?.messages],
  );
  const setDraft = (text: string) => editor.current?.replace(text, text.length);
  const runCommand = (command: AppCommandCall) => {
    if (command.name === "permissions") open("permissions", 0);
    else if (command.name === "effort") {
      if (menuHandlers.effortMenu) open(menuHandlers.effortMenu, 0);
      else onHint?.(t("This model has no effort setting."));
    } else onCommand(command);
  };
  const menuHandlers = useComposerChoices({
    client,
    threadId,
    thread,
    provider,
    everyModel,
    model,
    descriptors,
    interaction,
    catalogStatus: catalog.status,
    menu,
    query,
    cursor,
    cwd,
    completion,
    pathTrigger,
    editor,
    menuGeneration,
    mounted,
    where,
    earlierPrompts,
    close,
    openMenu: (id) => open(id, 0),
    onCommand: runCommand,
  });
  const { plan } = menuHandlers;
  const rows =
    menu === "shell"
      ? shellCompletion.entries.map(({ name, folder }) => ({
          id: name,
          label: folder ? `${name}/` : name,
          detail: "",
        }))
      : menuHandlers.rows;
  const index = Math.max(0, Math.min(cursor, rows.length - 1));
  const choose = (selected: number) => {
    if (menu !== "shell") {
      menuHandlers.choose(selected);
      return;
    }
    const entry = shellCompletion.entries[selected];
    const live = editor.current?.snapshot();
    // Keys that came with this one may have moved the cursor since the list was drawn.
    if (!entry || !shellWord || live?.text !== snapshot.text || live.cursor !== snapshot.cursor)
      return;
    const completed = completeShellWord(live.text, shellWord, entry);
    editor.current?.replace(completed.text, completed.cursor);
  };
  // Attenna shows the model, and a setting only when it is not the usual one. The rest is in "/".
  const buttons = attenna
    ? menuHandlers.buttons.filter(
        ({ id }) =>
          id === "models" ||
          id === menuHandlers.effortMenu ||
          (id === "mode" && plan) ||
          (id === "permissions" && interaction.runtimeMode !== null),
      )
    : menuHandlers.buttons;
  const labelWidths = buttons.map((button) => stringWidth(button.label));
  const providerLabel = inlineTerminalText(provider?.displayName ?? "");
  const controlRoom = Math.max(1, width - COMPOSER_INSET - (attenna ? 7 : 0));
  // The provider's name is only a reminder, so it is the first thing to go.
  const showProvider =
    !attenna &&
    providerLabel.length > 0 &&
    labelWidths.reduce((sum, label) => sum + label + CONTROL_SEPARATOR.length, 0) +
      stringWidth(providerLabel) +
      1 <=
      controlRoom;
  const controlWidths = fitInlineWidths(labelWidths, controlRoom, CONTROL_SEPARATOR.length);
  // The provider may know commands it does not list, so a second Enter still sends one.
  const confirmedUnknown = useRef<string | null>(null);
  const submit = () => {
    const draft = editor.current?.snapshot().text ?? interaction.draft;
    if (shellMode) {
      const command = draft.trim();
      if (!command || shellRun) return;
      if (!client.runLocalCommand || !commandFolder) {
        onHint?.(t("Shell commands run only when the server is on this computer. Try /terminal."));
        return;
      }
      const controller = new AbortController();
      setShellRun({ command, controller });
      setDraft("");
      void client.runLocalCommand(command, commandFolder, controller.signal).then((result) => {
        const output = normalizeTerminalText(result.output).trimEnd();
        client.actions.addPaste(
          registry,
          threadId,
          `I ran this in the shell:\n\n\`\`\`\n$ ${command}\n${output}\n\`\`\`\n${result.exitCode === null ? "It was stopped." : `Exit code: ${result.exitCode}`}\n`,
          `$ ${inlineTerminalText(command).slice(0, 40)} · ${result.exitCode === null ? "stopped" : `exit ${result.exitCode}`}`,
        );
        if (!mounted.current) return;
        setShellRun(null);
        setShellMode(false);
        if (!showPastes) onTogglePastes?.();
      });
      return;
    }
    const mode = /^\/(plan|default)(?:\s+([\s\S]+))?$/u.exec(draft.trim());
    if (mode) {
      const chosen = mode[1] === "plan" ? "plan" : "default";
      if (!client.actions.setInteractionMode(registry, threadId, chosen)) return;
      setDraft(mode[2] ?? "");
      if (!mode[2]) return;
    }
    const model = /^\/model(?:\s+(.*))?$/u.exec(draft.trim());
    if (model) {
      setDraft("");
      open("models", 0, model[1] ?? "");
      return;
    }
    const command = parseAppCommand(draft, where, face);
    if (command) {
      setDraft("");
      runCommand(command);
      return;
    }
    const unknown = /^\/([a-z][\w:-]*)(?=\s|$)/iu.exec(draft.trim())?.[1];
    if (unknown && !menuHandlers.isKnownCommand(unknown) && confirmedUnknown.current !== draft) {
      confirmedUnknown.current = draft;
      onHint?.(t`Unknown command: /${unknown}. Press Enter again to send it as a message.`);
      return;
    }
    onSubmit();
    if (stash !== null) stashReturns.current = true;
  };
  // A stashed message comes back once the one sent in its place has left the box.
  const stashReturns = useRef(false);
  useEffect(() => {
    if (!stashReturns.current || interaction.draft !== "" || stash === null) return;
    stashReturns.current = false;
    editor.current?.replace(stash, stash.length);
    setStash(null);
  }, [interaction.draft, stash]);
  const clearDraft = () => {
    historyPosition.current = null;
    setDraft("");
  };
  /** Up brings a discarded message back, like one that was sent. */
  const discarded = useRef<string | null>(null);
  const discardDraft = () => {
    discarded.current = editor.current?.snapshot().text || discarded.current;
    clearDraft();
  };
  const focusCount = suggestedReplies.length + buttons.length + 1;
  const recallPrompt = (direction: "backward" | "forward") => {
    if (interaction.pending || interaction.attachments.length || interaction.attachmentPending)
      return false;
    const control = editor.current;
    if (!control?.isAtHistoryBoundary(direction)) return false;
    const step = stepComposerPromptHistory({
      direction,
      entries: [
        ...buildComposerPromptHistoryEntries(thread?.messages ?? []),
        ...(discarded.current ? [{ id: "discarded", prompt: discarded.current }] : []),
      ],
      position: historyPosition.current,
      currentPrompt: control.snapshot().text,
    });
    if (!step) return false;
    recalling.current = true;
    try {
      control.replace(step.prompt, step.prompt.length);
      historyPosition.current = step.position;
      // A recalled slash command is a draft, not a request to open the skills menu.
      const trigger = skillCompletionAt(step.prompt, step.prompt.length);
      const recalledPath = pathCompletionAt(step.prompt, step.prompt.length);
      setDismissed(
        recalledPath
          ? JSON.stringify(["path", recalledPath.start, recalledPath.end, recalledPath.query])
          : trigger
            ? JSON.stringify([trigger.start, trigger.end, trigger.query])
            : null,
      );
    } finally {
      recalling.current = false;
    }
    return true;
  };
  useEffect(() => {
    onMenuChange?.(menu !== null);
  }, [menu, onMenuChange]);
  // Stays registered under dialogs, which take the keys, so help and the palette can list it.
  const composerHasFocus = focused && visible;
  const tone: ThemeToken = !focused
    ? "border"
    : shellMode || shellRun
      ? "success"
      : plan
        ? "highlight"
        : "secondary";
  const empty = interaction.draft.length === 0;
  /**
   * Keys that mean something only in an empty message ask the editor itself: when several arrive at
   * once, the ones before this key are not in the draft yet.
   */
  const inEmptyMessage = (run: () => void) => () =>
    (editor.current?.snapshot().text ?? "").length === 0 ? run() : false;
  useKeyLayer("menu", {
    active: composerHasFocus && menu !== null,
    typing: true,
    bindings: {
      "menu.close": close,
      "menu.up": () => setCursor((value) => Math.max(0, value - 1)),
      "menu.down": () => setCursor((value) => Math.min(Math.max(0, rows.length - 1), value + 1)),
      "menu.choose": (key) => {
        // In a shell Enter runs what is written. It only takes a name that was pointed at.
        if (menu === "shell" && key?.name !== "tab" && cursor === 0) submit();
        else choose(index);
      },
    },
  });
  const onSuggestedReplies =
    suggestedReplies.length > 0 &&
    ((focus === 0 && interaction.draft.length === 0) ||
      (focus > 0 && focus <= suggestedReplies.length));
  const pasteImage = (asked: boolean) => {
    void withClipboardImage((path) => client.actions.attachImages(registry, threadId, [path])).then(
      (found) => {
        if (found) onActivate();
        else if (asked) onHint?.(t("No image on the clipboard."));
      },
    );
  };
  usePaste((event) => {
    // Cmd+V with a picture on the clipboard arrives as an empty paste.
    if (!active || !visible || event.bytes.length > 0) return;
    event.preventDefault();
    pasteImage(false);
  });
  useKeyLayer("composer", {
    active: composerHasFocus,
    typing: focus === 0,
    bindings: {
      "composer.recallPrompt": {
        enabled: menu === null && focus === 0 && !shellMode,
        run: (key) => recallPrompt(key?.name === "up" ? "backward" : "forward") || false,
      },
      "composer.chooseReply": {
        enabled: menu === null && onSuggestedReplies,
        run: (key) => {
          const offset = key?.name === "up" || key?.name === "left" ? -1 : 1;
          setFocus((current) => {
            if (current < 1 || current > suggestedReplies.length)
              return offset < 0 ? suggestedReplies.length : 1;
            return ((current - 1 + offset + suggestedReplies.length) % suggestedReplies.length) + 1;
          });
        },
      },
      "composer.send": {
        enabled: menu === null && focus === 0 && !suggestedReplies.length,
        label: sendLabel,
        run: () => false,
      },
      "composer.newline": { enabled: menu === null && focus === 0, run: () => false },
      "composer.skills": {
        enabled: menu === null && focus === 0 && !suggestedReplies.length,
        run: () => false,
      },
      "composer.activateControl": {
        enabled: menu === null && focus > 0,
        run: () => {
          if (focus <= suggestedReplies.length) chooseSuggestedReply(focus - 1);
          else {
            const button = buttons[focus - suggestedReplies.length - 1];
            if (button) open(button.id, focus);
          }
        },
      },
      "composer.nextControl": {
        enabled: menu === null,
        label: onFocusNext ? t("Options/agents") : t("Options"),
        run: () => {
          if (shellMode) setAsked(shellKey);
          else if (onFocusNext && focus === focusCount - 1) onFocusNext();
          else setFocus((value) => (value + 1) % focusCount);
        },
      },
      "composer.cycleMode": {
        enabled: menu === null,
        run: () => {
          const next = nextComposerMode({
            runtimeMode: menuHandlers.runtimeMode,
            plan,
            planSupported: menuHandlers.planSupported,
          });
          if (next === "plan") client.actions.setInteractionMode(registry, threadId, "plan");
          else {
            if (plan) client.actions.setInteractionMode(registry, threadId, "default");
            client.actions.setRuntimeMode(registry, threadId, next);
          }
        },
      },
      "composer.escape": {
        enabled: menu === null,
        run: () => {
          if (shellRun) shellRun.controller.abort();
          else if (focus > 0) setFocus(0);
          else if (shellMode) setShellMode(false);
          else if (onAnswer) onAnswer();
          else if (onInterrupt?.()) disarm();
          else if (!empty) {
            if (pressedTwice("clear", t("Press Esc again to clear"))) discardDraft();
          } else if (onRewind && pressedTwice("rewind", t("Press Esc again to rewind"))) onRewind();
        },
      },
      "composer.interrupt": () => {
        if (editor.current?.copySelection()) {
          onHint?.(t("Copied to clipboard."));
          return;
        }
        if (shellRun) shellRun.controller.abort();
        else if (onInterrupt?.()) disarm();
        else if (shellMode && empty) setShellMode(false);
        else if (!empty || interaction.attachments.length > 0) {
          close();
          discardDraft();
          for (const attachment of interaction.attachments)
            client.actions.removeAttachment(registry, threadId, attachment.id!);
        } else return false;
      },
      "composer.deleteForward": {
        enabled: !empty,
        run: () => {
          const live = editor.current?.snapshot();
          if (!live) return;
          const next = Array.from(live.text.slice(live.cursor))[0] ?? "";
          if (next)
            editor.current?.replace(
              live.text.slice(0, live.cursor) + live.text.slice(live.cursor + next.length),
              live.cursor,
            );
        },
      },
      "composer.help": {
        enabled: menu === null && focus === 0 && empty && !shellMode,
        run: inEmptyMessage(() => onCommand({ name: "help", argument: "" })),
      },
      "composer.shellMode": {
        enabled: menu === null && focus === 0 && empty && !shellMode && shellRun === null,
        run: inEmptyMessage(() => setShellMode(true)),
      },
      "composer.leaveShellMode": {
        enabled: shellMode && empty,
        run: inEmptyMessage(() => setShellMode(false)),
      },
      "composer.openTranscript": {
        enabled: menu === null && onOpenTranscript !== undefined,
        run: () => onOpenTranscript?.(),
      },
      "composer.searchHistory": {
        enabled: menu === null && (thread?.messages.length ?? 0) > 0,
        run: () => open("history", 0),
      },
      "composer.chooseModel": () => open("models", 0),
      "composer.chooseEffort": {
        enabled: menuHandlers.effortMenu !== null,
        run: () => open(menuHandlers.effortMenu!, 0),
      },
      "composer.choosePermissions": () => open("permissions", 0),
      "composer.externalEditor": {
        enabled: menu === null,
        run: () => {
          const text = editor.current?.snapshot().text ?? interaction.draft;
          renderer.suspend();
          const edited = editInExternalEditor(text);
          renderer.resume();
          if ("error" in edited) onHint?.(edited.error);
          else setDraft(edited.text);
        },
      },
      "composer.stash": {
        enabled: menu === null && (!empty || stash !== null),
        run: () => {
          if (!empty) {
            setStash(editor.current?.snapshot().text ?? interaction.draft);
            clearDraft();
            onHint?.(t("Message set aside. It comes back after you send, or with Ctrl+S."));
          } else if (stash !== null) {
            setDraft(stash);
            setStash(null);
            onHint?.(null);
          }
        },
      },
      "composer.editQueued": {
        enabled: menu === null && focus === 0 && empty && onEditQueued !== undefined,
        run: inEmptyMessage(() => onEditQueued?.()),
      },
      "composer.scroll": {
        enabled: menu === null && !showPastes && onScroll !== undefined,
        run: (key) => onScroll?.(key?.name === "pageup" ? -1 : 1),
      },
      "composer.live": {
        enabled: menu === null && empty && onScroll !== undefined,
        run: inEmptyMessage(() => onScroll?.("end")),
      },
      "composer.editPastes": {
        enabled: menu === null && interaction.pastes.length > 0,
        run: editPastes,
      },
      "composer.scrollPastes": {
        enabled: showPastes && menu === null,
        run: (key) => {
          pastePreview.current?.scrollBy(key?.name === "pageup" ? -1 : 1, "viewport");
        },
      },
      "composer.pasteImage": () => pasteImage(true),
      "composer.removeAttachment": {
        enabled: interaction.attachments.length > 0,
        run: () => {
          client.actions.removeAttachment(registry, threadId, interaction.attachments.at(-1)!.id!);
        },
      },
    },
  });
  const attachmentHeight = interaction.attachments.length > 0 ? 1 : 0;
  const suggestedReplyHeight = suggestedReplies.length > 0 ? 1 : 0;
  const height = editorHeight + attachmentHeight + suggestedReplyHeight + pastePreviewHeight + 4;
  return (
    <Stack
      id="conversation-composer"
      visible={visible}
      height={height}
      flexShrink={0}
      width="100%"
      overflow="visible"
    >
      <MessageFrame
        round={attenna}
        focused={focused}
        tone={tone}
        width={width}
        height={height}
        onActivate={onActivate}
      >
        {interaction.pastes.length && onTogglePastes ? (
          <Stack height={pastePreviewHeight} flexShrink={0} flexDirection="column">
            <Stack height={1} flexDirection="row" gap={2}>
              <PasteAction
                id="paste-visibility-toggle"
                action="composer.togglePastes"
                label={showPastes ? t("hide pasted text") : t("show pasted text")}
                onPress={() => {
                  if (active) onTogglePastes();
                }}
              />
              <PasteAction
                id="paste-edit"
                action="composer.editPastes"
                label={t("edit it")}
                onPress={() => {
                  if (active) editPastes();
                }}
              />
            </Stack>
            {showPastes ? (
              <scrollbox
                ref={pastePreview}
                id="pasted-text-preview"
                height={pastePreviewHeight - 1}
                width="100%"
                scrollX={false}
              >
                <Text selectable wrapMode="word" flexShrink={0}>
                  {pastedText}
                </Text>
              </scrollbox>
            ) : null}
          </Stack>
        ) : null}
        <PromptEditor
          control={editor}
          initialCursor={savedComposer?.cursor ?? interaction.draft.length}
          value={interaction.draft}
          onChange={updateDraft}
          onSnapshot={updateSnapshot}
          onActivate={() => {
            onActivate();
            close();
          }}
          onSubmit={() => {
            if (shellMode) {
              submit();
              return;
            }
            const live = editor.current?.snapshot();
            const trigger = live ? skillCompletionAt(live.text, live.cursor) : null;
            const path = live ? pathCompletionAt(live.text, live.cursor) : null;
            if (
              dropdown ||
              (path && JSON.stringify(["path", path.start, path.end, path.query]) !== dismissed) ||
              (trigger && JSON.stringify([trigger.start, trigger.end, trigger.query]) !== dismissed)
            ) {
              if (live) updateSnapshot(live);
              return;
            }
            submit();
          }}
          focused={active && focused && focus === 0 && dropdown === null}
          height={editorHeight}
          placeholder={
            shellMode
              ? t('Run a command... "git status"')
              : (placeholder ?? (attenna ? t("Reply...") : t("Reply, / for commands, @ for files")))
          }
        />
        {suggestedReplies.length > 0 ? (
          <Stack height={1} flexShrink={0} flexDirection="row" width="100%" overflow="hidden">
            {suggestedReplies.map((reply, replyIndex) => (
              <Stack
                key={reply}
                id={`suggested-reply-${replyIndex}`}
                height={1}
                flexGrow={1}
                flexBasis={0}
                minWidth={0}
                {...(focused && focus === replyIndex + 1 && selectedBackground
                  ? { backgroundColor: selectedBackground }
                  : {})}
                onMouseDown={(event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  event.stopPropagation();
                  chooseSuggestedReply(replyIndex);
                }}
              >
                <Text
                  height={1}
                  tone={focused && focus === replyIndex + 1 ? "accent" : "muted"}
                  wrapMode="none"
                  truncate
                >
                  {inlineTerminalText(reply)}
                </Text>
              </Stack>
            ))}
          </Stack>
        ) : null}
        {interaction.attachments.length > 0 ? (
          <Stack height={1} flexShrink={0} flexDirection="row" width="100%" overflow="hidden">
            {interaction.attachments.map((attachment, attachmentIndex) => (
              <Text
                key={attachment.id ?? `${attachment.name}:${attachmentIndex}`}
                height={1}
                flexShrink={0}
                tone="accent"
                wrapMode="none"
                onMouseDown={(event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  event.stopPropagation();
                  client.actions.removeAttachment(registry, threadId, attachment.id!);
                }}
              >
                {`${attachmentIndex ? " " : ""}[${attachment.type === "image" ? t("Image") : t("File")} #${attachmentIndex + 1}]`}
              </Text>
            ))}
            <Text height={1} flexGrow={1} tone="muted" wrapMode="none" truncate>
              {interaction.attachmentPending
                ? t("  Loading...")
                : t("  Click or Ctrl+Backspace to remove")}
            </Text>
          </Stack>
        ) : null}
        <Stack height={1} flexShrink={0} />
        {/* Keyed, because OpenTUI keeps a gap that a reused row no longer asks for. */}
        {shellRun ? (
          <Stack key="running" height={1} flexShrink={0} flexDirection="row" gap={1}>
            <Scanner tone="success" surface="element" />
            <Text height={1} flexShrink={1} minWidth={0} wrapMode="none" truncate>
              {inlineTerminalText(shellRun.command)}
            </Text>
            <KeyHint action="composer.escape" label={t("stop")} />
          </Stack>
        ) : shellMode ? (
          <Stack key="shell" height={1} flexShrink={0} flexDirection="row" gap={2}>
            <Text height={1} tone="success" flexShrink={0}>
              {t("Shell")}
            </Text>
            <KeyHint action="composer.nextControl" label={t("complete")} />
            <KeyHint action="composer.escape" label={t("leave")} />
          </Stack>
        ) : (
          <Stack
            key="settings"
            id="composer-controls"
            height={1}
            flexShrink={0}
            flexDirection="row"
            width="100%"
            overflow="hidden"
          >
            {buttons.map((button, buttonIndex) => (
              <Stack key={button.id} height={1} flexShrink={0} flexDirection="row">
                {buttonIndex > 0 ? (
                  <Text height={1} tone="muted" selectable={false}>
                    {CONTROL_SEPARATOR}
                  </Text>
                ) : null}
                <Button
                  id={`composer-${button.id}`}
                  label={truncateEnd(
                    inlineTerminalText(button.label),
                    controlWidths[buttonIndex]!,
                    capabilities.unicode,
                  )}
                  width={controlWidths[buttonIndex]!}
                  tone={button.tone}
                  focused={focused && focus === suggestedReplies.length + buttonIndex + 1}
                  selected={dropdown === button.id}
                  onPress={() => open(button.id, suggestedReplies.length + buttonIndex + 1)}
                />
                {button.id === "models" && showProvider ? (
                  <Text height={1} tone="muted" selectable={false}>
                    {` ${providerLabel}`}
                  </Text>
                ) : null}
              </Stack>
            ))}
            {attenna ? (
              <>
                <Stack flexGrow={1} />
                <SendButton
                  stop={working && empty}
                  ready={!empty || interaction.attachments.length > 0}
                  onPress={() => {
                    if (!active) return;
                    if (working && empty) onInterrupt?.();
                    else submit();
                  }}
                />
              </>
            ) : null}
          </Stack>
        )}
      </MessageFrame>
      {menu ? (
        <ComposerMenu
          menu={menu}
          title={menuHandlers.title}
          rows={rows}
          selected={index}
          bottom={height}
          room={Math.max(4, availableHeight - height)}
          active={active}
          query={query}
          onQuery={(value) => {
            setQuery(value);
            setCursor(0);
          }}
          onChoose={choose}
          status={
            interaction.error ??
            refreshError ??
            (catalog.status === "error"
              ? t("Catalog unavailable. Reconnect from history.")
              : menu !== "models"
                ? ""
                : refreshing
                  ? t("Refreshing...")
                  : interaction.pending || interaction.modelPending
                    ? t("Applying selection...")
                    : "")
          }
          statusFailed={Boolean(interaction.error || refreshError)}
          empty={
            menu === "files"
              ? menuHandlers.filesEmpty
              : catalog.status === "loading" || refreshing
                ? t("Loading...")
                : catalog.status === "error"
                  ? t("Catalog unavailable. Reconnect from history.")
                  : t("No matching items")
          }
        />
      ) : null}
    </Stack>
  );
}
