import { RegistryContext, useAtomValue } from "@effect/atom-react";
import type { OrchestrationProjectShell, ProjectId, ThreadId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useContext, useEffect, useMemo, useState } from "react";
import type { AppCommandCall } from "../../features/chat/appCommands.ts";
import {
  attennaModel,
  DRAFT_THREAD_ID,
  newThreadDefaults,
  type DraftClient,
} from "../../features/chat/draftThread.ts";
import {
  availableModelChoices,
  favoriteChoicesFirst,
  type FavoriteModel,
} from "../../features/chat/providerChoices.ts";
import { applyLaunchChoices, type LaunchChoices } from "../../features/chat/launchChoices.ts";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import type { TuiThreadShell } from "../../connection/models.ts";
import { AttennaHome } from "../attenna/AttennaHome.tsx";
import { useUi } from "../../ui/context.tsx";
import { displayPath, truncateStart } from "../../ui/displayPath.ts";
import { Logo } from "../../ui/Logo.tsx";
import { LOGO_HEIGHT, LOGO_WIDTH } from "../../ui/logoLines.ts";
import { Scanner } from "../../ui/motion.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { inlineTerminalText } from "../../ui/textLayout.ts";
import type { ThemeToken } from "../../ui/theme.ts";
import { TextButton } from "../../ui/TextButton.tsx";
import { AnimationGate } from "../../ui/ThreadActivityIndicator.tsx";
import { TUI_VERSION } from "../../version.ts";
import { Composer } from "../composer/Composer.tsx";
import { composerSize } from "../composer/composerSize.ts";
import { KeyHint } from "../conversation/FooterRow.tsx";
import { t } from "../../ui/language.ts";

const EXAMPLES = [
  "Fix a TODO in the codebase",
  "What is the tech stack of this project?",
  "Fix broken tests",
] as const;
const CHANGE = "Change folder";
const MAX_WIDTH = 75;
const ATTENNA_WIDTH = 90;
const NO_THREADS: readonly TuiThreadShell[] = [];
/** Rows that hold the message box a little below the middle, where opencode puts it. */
const TOP_OFFSET = 3;

export interface HomeProps {
  readonly client: TuiClient;
  readonly draft: DraftClient;
  readonly width: number;
  readonly height: number;
  readonly active: boolean;
  /** Where the thread starts. Null while the folder is not a project yet. */
  readonly project: OrchestrationProjectShell | null;
  /** The folder to add as a project with the first message, when there is no project. */
  readonly folder: string | null;
  /** Until the server's projects are in, nothing is known about the folder. */
  readonly loading: boolean;
  /** Attenna's last conversations, newest first. */
  readonly recent?: readonly TuiThreadShell[];
  readonly onOpenThread?: (thread: TuiThreadShell) => void;
  /** Goes to the other side of the app, where the server has one. */
  readonly onSwitch?: (() => void) | undefined;
  readonly favorites: readonly FavoriteModel[];
  readonly hint?: string | null;
  /** What the command line chose, applied as soon as the models are known. */
  readonly takeChoices?: () => LaunchChoices | undefined;
  /** A first message is on its way, or could not be sent after all. */
  readonly onAsk?: (sending: boolean) => void;
  readonly onStarted: (projectId: ProjectId, threadId: ThreadId) => void;
  readonly onProblem: (text: string) => void;
  readonly onCommand: (command: AppCommandCall) => void;
  readonly onChooseFolder: () => void;
  readonly onChooseMachine?: (() => void) | undefined;
}

/** The first screen: a name, one message box, and nothing else to decide. */
export function Home({
  client,
  draft,
  width,
  height,
  active,
  project,
  folder,
  loading,
  recent = NO_THREADS,
  onOpenThread,
  onSwitch,
  favorites,
  hint = null,
  takeChoices,
  onAsk,
  onStarted,
  onProblem,
  onCommand,
  onChooseFolder,
  onChooseMachine,
}: HomeProps) {
  const registry = useContext(RegistryContext);
  const { capabilities, face } = useUi();
  const attenna = face === "attenna";
  const catalog = useAtomValue(client.providers);
  const settings = useAtomValue(client.settings);
  const shellStatus = useAtomValue(client.shell).status;
  // Projects saved from the last visit show before the server can take a message.
  const connected = useAtomValue(client.connection).phase === "connected" && shellStatus === "live";
  const interaction = useAtomValue(draft.client.actions.state(DRAFT_THREAD_ID));
  const thread = Option.getOrNull(useAtomValue(draft.state).data);
  const [example] = useState(() => EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)]!);
  const [showPastes, setShowPastes] = useState(false);
  const [composerHint, setComposerHint] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [chosenMode, setChosenMode] = useState<"local" | "worktree" | null>(null);
  const [refs, setRefs] = useState<{ readonly base: string; readonly current: string | null }>({
    base: "main",
    current: null,
  });
  const cwd = project?.workspaceRoot ?? folder;
  const defaults = useMemo(() => {
    const usual = newThreadDefaults(settings, catalog, project, favorites);
    const remembered = attenna ? attennaModel(client.session, catalog) : null;
    return remembered ? { ...usual, modelSelection: remembered } : usual;
  }, [client, attenna, settings, catalog, project, favorites]);
  const mode = attenna ? "local" : (chosenMode ?? defaults.mode);
  const ready = settings !== null && catalog.status === "live" && defaults.modelSelection !== null;
  useEffect(() => {
    if (ready && defaults.modelSelection)
      draft.aim(registry, project, defaults.modelSelection, defaults.runtimeMode, face);
  }, [registry, draft, ready, project, defaults, face]);
  // The remembered model may change in a conversation, and must win when home opens again.
  useEffect(() => (attenna ? () => draft.forgetModel("attenna") : undefined), [draft, attenna]);
  useEffect(() => {
    if (!cwd || attenna) return;
    let cancelled = false;
    setRefs({ base: "main", current: null });
    client.git?.listRefs(registry, cwd).then(
      (found) => {
        if (cancelled) return;
        const current = found.find((ref) => ref.current)?.name ?? null;
        const base =
          found.find((ref) => ref.isDefault && !ref.isRemote) ?? found.find((ref) => ref.isDefault);
        setRefs({ base: base?.name ?? current ?? "main", current });
      },
      // Not a Git folder: threads still start in it, only without a branch to show.
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [client, registry, cwd, attenna]);
  const everyModel = useMemo(
    () => favoriteChoicesFirst(availableModelChoices(catalog.providers), favorites),
    [catalog.providers, favorites],
  );
  const start = async () => {
    const written = registry.get(draft.client.actions.state(DRAFT_THREAD_ID));
    if (starting || (!written.draft.trim() && written.attachments.length === 0)) return;
    if (!connected) {
      onProblem(t("Still connecting. Try again in a moment."));
      return;
    }
    const target = project ?? (attenna ? "scratch" : folder ? { folder } : null);
    if (!target) {
      onProblem(t("Choose a folder first, with /cd."));
      return;
    }
    if (!ready) {
      onProblem(
        catalog.status === "live"
          ? t("No model is available. Set up a provider with /config.")
          : t("Still loading the models. Try again in a moment."),
      );
      return;
    }
    setStarting(true);
    onAsk?.(true);
    const result = await draft.start(registry, { project: target, mode, baseRef: refs.base });
    setStarting(false);
    if (typeof result === "string") {
      onAsk?.(false);
      onProblem(result);
    } else onStarted(result.projectId, result.threadId);
  };
  const [choices, setChoices] = useState(() => takeChoices?.());
  useEffect(() => {
    if (!choices || !connected || !ready || !thread) return;
    // oxlint-disable-next-line react/set-state-in-effect -- The command line's choices apply once.
    setChoices(undefined);
    void applyLaunchChoices(draft.client, registry, DRAFT_THREAD_ID, choices).then((problem) => {
      if (problem) onProblem(problem);
      else if (choices.prompt) void start();
    });
  });
  const paddingX = width < 44 ? 1 : 2;
  const boxWidth = Math.max(1, Math.min(attenna ? ATTENNA_WIDTH : MAX_WIDTH, width - paddingX * 2));
  const size = composerSize({
    draft: interaction.draft,
    attachments: interaction.attachments,
    pastes: interaction.pastes,
    showPastes,
    replies: false,
    width: boxWidth,
    roomHeight: height,
    terminalHeight: height,
  });
  const footerHeight = height >= 16 ? 3 : height >= 14 ? 1 : 0;
  const showLogo = height >= 12 + size.height - 5 && width >= LOGO_WIDTH + paddingX * 2;
  const logoRows = showLogo ? LOGO_HEIGHT + 2 : 0;
  const blockHeight = logoRows + size.height + 1;
  const room = height - footerHeight;
  const top = Math.max(
    0,
    Math.min(room - blockHeight, Math.floor((room - TOP_OFFSET - blockHeight) / 2) + TOP_OFFSET),
  );
  const composerTop = top + logoRows;
  const plan = interaction.interactionMode === "plan";
  const tone: ThemeToken = plan ? "highlight" : "secondary";
  const message = hint ?? composerHint ?? interaction.error;
  const place = cwd
    ? `${displayPath(cwd)}${refs.current ? `:${inlineTerminalText(refs.current)}` : ""}`
    : loading
      ? t("Connecting...")
      : t("No project chosen");
  const showChange = !loading && boxWidth >= 44;
  const suffix = mode === "worktree" ? t(" (new worktree)") : "";
  const composer = (
    <Composer
      client={draft.client}
      threadId={DRAFT_THREAD_ID}
      where="home"
      folder={cwd}
      everyModel={everyModel}
      active={active && !starting}
      focused
      editorHeight={size.editorHeight}
      showPastes={showPastes}
      pastePreviewHeight={size.pastePreviewHeight}
      onTogglePastes={() => setShowPastes((value) => !value)}
      suggestedReplies={[]}
      availableHeight={attenna ? height - 2 : composerTop + size.height}
      width={boxWidth}
      onActivate={() => undefined}
      onHint={setComposerHint}
      onCommand={(command) => {
        if (command.name === "worktree") setChosenMode(mode === "worktree" ? "local" : "worktree");
        else onCommand(command);
      }}
      onSubmit={() => void start()}
      sendLabel={t("Send")}
      placeholder={attenna ? t("Ask Attenna") : t`Ask anything... "${t(example)}"`}
    />
  );
  if (attenna)
    return (
      <AttennaHome
        width={width}
        height={height}
        boxWidth={boxWidth}
        composer={composer}
        composerHeight={size.height}
        starting={starting}
        active={active}
        message={message}
        failed={interaction.error !== null && message === interaction.error}
        // The suggestions step aside once there is something to send.
        empty={interaction.draft.length === 0}
        recent={recent}
        onOpenThread={(thread) => {
          if (active) onOpenThread?.(thread);
        }}
        onSuggest={(text) => {
          if (active) draft.client.actions.setDraft(registry, DRAFT_THREAD_ID, text);
        }}
      />
    );
  return (
    <Stack
      id="home"
      width={width}
      height={height}
      paddingX={paddingX}
      flexDirection="column"
      alignItems="center"
    >
      <Stack height={top} flexShrink={0} />
      {showLogo ? (
        <Stack height={logoRows} flexShrink={0}>
          <Logo />
        </Stack>
      ) : null}
      {/* Its menus open upward over the logo, so it draws above it. */}
      <Stack width={boxWidth} height={size.height} flexShrink={0} zIndex={1} overflow="visible">
        {composer}
      </Stack>
      <Stack width={boxWidth} height={1} flexShrink={0} flexDirection="row">
        {starting ? (
          <Stack height={1} flexGrow={1} flexDirection="row" gap={1} paddingLeft={1}>
            <AnimationGate visible={active}>
              <Scanner tone={tone} />
            </AnimationGate>
            <Text height={1} tone="muted">
              {project ? t("Starting...") : t("Adding the folder...")}
            </Text>
          </Stack>
        ) : (
          <Text
            id="home-location"
            height={1}
            flexGrow={message === null ? 0 : 1}
            flexShrink={1}
            minWidth={0}
            wrapMode="none"
            truncate
            onMouseDown={(event) => {
              if (event.button === 0 && active && message === null) onChooseFolder();
            }}
            tone={interaction.error && message === interaction.error ? "danger" : "muted"}
          >
            {message ??
              truncateStart(
                place,
                Math.max(
                  8,
                  boxWidth - 18 - suffix.length - (showChange ? t(CHANGE).length + 4 : 0),
                ),
                capabilities.unicode,
              ) + suffix}
          </Text>
        )}
        {!starting && message === null ? (
          <>
            {showChange ? (
              <Stack height={1} flexShrink={0} paddingLeft={2}>
                <TextButton
                  id="home-change-folder"
                  label={t(CHANGE)}
                  onPress={() => {
                    if (active) onChooseFolder();
                  }}
                />
              </Stack>
            ) : null}
            <Stack flexGrow={1} />
          </>
        ) : null}
        <KeyHint action="commandPalette.toggle" label={t("commands")} />
      </Stack>
      <Stack flexGrow={1} />
      {footerHeight > 0 && width >= 44 ? (
        <Stack
          width="100%"
          height={footerHeight}
          flexShrink={0}
          flexDirection="row"
          paddingY={footerHeight > 1 ? 1 : 0}
        >
          <Stack
            id="home-machine"
            height={1}
            flexGrow={1}
            flexShrink={1}
            minWidth={0}
            onMouseDown={(event) => {
              if (event.button === 0 && active) onChooseMachine?.();
            }}
          >
            <Text
              height={1}
              // Elsewhere than on this computer, the name is worth noticing.
              tone={client.machines?.current ? "accent" : "muted"}
              wrapMode="none"
              truncate
              selectable={false}
            >
              {inlineTerminalText(client.label)}
            </Text>
          </Stack>
          {onSwitch && width >= 64 ? (
            <Stack
              id="home-switch"
              height={1}
              flexShrink={0}
              paddingRight={3}
              onMouseDown={(event) => {
                if (event.button === 0 && active) onSwitch();
              }}
            >
              <Text height={1} tone="accent" wrapMode="none" selectable={false}>
                {capabilities.unicode ? "✦ Attenna" : "Attenna"}
              </Text>
            </Stack>
          ) : null}
          {width >= 64 ? (
            <Text height={1} flexShrink={0} tone="muted">
              {TUI_VERSION}
            </Text>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  );
}
