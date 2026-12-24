import "../i18n.ts";
import { usageSummaryInput } from "@t3tools/client-runtime/state/usage";
import {
  withProviderUsageAccess,
  type EditorId,
  type ProjectScript,
  type UsageAccessRequest,
  type UsageSummary,
  type UsageSummaryInput,
} from "@t3tools/contracts";
import {
  projectScriptRuntimeEnv,
  projectScriptTerminalInput,
} from "@t3tools/shared/projectScripts";
import type { LimitPresentations } from "@t3tools/shared/usageLimits";
import type { TranscriptImage } from "../features/chat/transcriptImages.ts";
import {
  appendTuiProtocol,
  tuiProtocolCompatibilityError,
  tuiProtocolVersion,
} from "./protocol.ts";
import { makeV1ProtocolClient } from "./v1/rpc.ts";
import { createV1State } from "./v1/state.ts";
import { executeV1Command } from "./v1/commands.ts";
import type { TuiProposedPlan, TuiShellState, TuiThreadState, TuiThreadShell } from "./models.ts";
import { planThreadCommands, type PlanSourceThread } from "../features/chat/proposedPlan.ts";
import {
  Connection,
  ConnectionBlockedError,
  Connectivity,
  CredentialStore,
  EnvironmentRegistry,
  PrimaryConnectionRegistration,
  PrimaryConnectionTarget,
  ProfileStore,
  Wakeups,
  AVAILABLE_CONNECTION_STATE,
  environmentMismatchError,
  mapRemoteEnvironmentError,
  type SupervisorConnectionState,
} from "@t3tools/client-runtime/connection";
import {
  ConnectionPersistenceError,
  Persistence,
  ClientCapabilities,
} from "@t3tools/client-runtime/platform";
const { ConnectionRegistrationStore, ConnectionTargetStore, EnvironmentCacheStore } = Persistence;
const { SshEnvironmentGateway } = ClientCapabilities;
import { resolveRemoteWebSocketConnectionUrl } from "@t3tools/client-runtime/authorization";
import {
  deriveWsBaseUrl,
  fetchRemoteEnvironmentDescriptor,
} from "@t3tools/client-runtime/environment";
import { layerRemoteHttpClient } from "@t3tools/client-runtime/rpc";
import { createEnvironmentCatalogAtoms } from "@t3tools/client-runtime/state/connections";
import * as ClientState from "@t3tools/client-runtime/state/client-state";
import { createServerEnvironmentAtoms } from "@t3tools/client-runtime/state/server";
import { createEnvironmentSessionAtoms } from "@t3tools/client-runtime/state/session";
import { createTerminalEnvironmentAtoms } from "@t3tools/client-runtime/state/terminal";
import type { CommandOutputView } from "@t3tools/client-runtime/state/command-output";
import { createOrchestrationEnvironmentAtoms } from "@t3tools/client-runtime/state/orchestration";
import { createReviewEnvironmentAtoms } from "@t3tools/client-runtime/state/review";

import {
  presentShell,
  presentShellState,
  presentThreadState,
  turnItemText,
} from "./presentation.ts";
import { runCommand } from "./runCommand.ts";
import { executeTuiCommand, type TuiCommand } from "./commands.ts";
import type { ProviderCatalog } from "../features/chat/providerChoices.ts";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import {
  createEnvironmentShellAtoms,
  ShellSnapshotLoader,
} from "@t3tools/client-runtime/state/shell";
import {
  createEnvironmentThreadStateAtoms,
  EMPTY_ENVIRONMENT_THREAD_STATE,
  ThreadHistoryController,
  BoundedThreadSnapshotLoader,
} from "@t3tools/client-runtime/state/threads";
import {
  ORCHESTRATION_V2_WS_METHODS,
  TurnItemId,
  WS_METHODS,
  type ServerSettings,
  type UploadChatImageAttachment,
  type ChatAttachment,
  type EnvironmentId,
  type FilesystemBrowseResult,
  type OrchestrationThreadSearchMatch,
  CommandId,
  RunId,
  ThreadId,
  type GitResolvedPullRequest,
  type ExecutionEnvironmentCapabilities,
  type ModelSelection,
  type PullRequestActionInput,
  type PullRequestActivity,
  type PullRequestDiffResult,
  type PullRequestSubmitReviewInput,
  type PullRequestChecks,
  type PullRequestDetail,
  type PullRequestListEntry,
  type PullRequestListState,
  type PullRequestRef,
  type PullRequestStack,
  type RuntimeMode,
  type VcsPullResult,
  type GitRunStackedActionResult,
  type GitStackedAction,
  type ProjectId,
  type VcsRef,
  type VcsStatusResult,
  type ProjectSearchEntriesInput,
  type ProjectSearchEntriesResult,
  type ProjectWriteFileInput,
  type SecretRequestAnswerInput,
  type ProviderAuthCancelInput,
  type ProviderAuthCompleteInput,
  type ProviderAuthRespondInput,
  type ProviderAuthStartInput,
  type ProviderAuthState,
  type ProviderInstallCancelInput,
  type ProviderInstallState,
  type ProviderInstanceId,
  type ProviderInstanceMutation,
  type ServerProviderUpdateInput,
  type ServerSettingsPatch,
} from "@t3tools/contracts";
import { makeNewThreadActions, type NewThreadActions } from "../features/chat/newThread.ts";
import { makeNewProjectActions, type NewProjectActions } from "../features/projects/newProject.ts";
import {
  createEnvironmentCommand,
  createEnvironmentRpcCommand,
} from "@t3tools/client-runtime/state/runtime";
import { makeThreadInteractions, type ThreadInteractions } from "../features/chat/interactions.ts";
import {
  makeThreadManagementActions,
  type ThreadManagementActions,
} from "../features/threads/management.ts";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Signature from "effect/crypto/Signature";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpBody from "effect/http/HttpBody";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Cause from "effect/Cause";
import * as DateTime from "effect/DateTime";
import {
  createPullRequestEnvironmentAtoms,
  PullRequestDiffLoader,
} from "@t3tools/client-runtime/state/pull-requests";
import {
  createVcsActionManager,
  createVcsEnvironmentAtoms,
  type VcsActionState,
} from "@t3tools/client-runtime/state/vcs";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { AsyncResult, Atom, type AtomRegistry } from "effect/reactivity";
import * as Socket from "effect/socket/Socket";
import * as FetchHttpClient from "effect/http/FetchHttpClient";

import type { TuiSessionState } from "../persistence/sessionState.ts";
import { saveAttennaModel } from "../features/chat/draftThread.ts";
import type { SelfUpdate } from "../platform/selfUpdate.ts";
import { runLocalCommand, type RunLocalCommand } from "../platform/localShell.ts";
import type { TuiMachines } from "./machines.ts";
import type { ReattachedAuthenticatedTuiEnvironment } from "./authenticatedEnvironment.ts";
import { t } from "../ui/language.ts";

/** Source control for one checkout. Each method rejects with a message written for the user. */
export interface TuiGit {
  readonly actionState: (cwd: string) => Atom.Atom<VcsActionState>;
  readonly status: (registry: AtomRegistry.AtomRegistry, cwd: string) => Promise<VcsStatusResult>;
  readonly run: (
    registry: AtomRegistry.AtomRegistry,
    target: {
      readonly cwd: string;
      readonly threadId: ThreadId;
      readonly projectId: ProjectId;
    },
    input: {
      readonly action: GitStackedAction;
      readonly commitMessage?: string;
      readonly featureBranch?: boolean;
    },
  ) => Promise<GitRunStackedActionResult>;
  readonly pull: (registry: AtomRegistry.AtomRegistry, cwd: string) => Promise<VcsPullResult>;
  readonly removeWorktree: (
    registry: AtomRegistry.AtomRegistry,
    input: { readonly cwd: string; readonly path: string },
  ) => Promise<void>;
  readonly listRefs: (
    registry: AtomRegistry.AtomRegistry,
    cwd: string,
  ) => Promise<readonly VcsRef[]>;
  readonly switchRef: (
    registry: AtomRegistry.AtomRegistry,
    input: { readonly cwd: string; readonly refName: string },
  ) => Promise<string | null>;
  readonly createRef: (
    registry: AtomRegistry.AtomRegistry,
    input: { readonly cwd: string; readonly refName: string },
  ) => Promise<string>;
}

/** Pull requests through the server's source control host. Rejects with a readable message. */
export interface TuiPullRequests {
  readonly list: (
    registry: AtomRegistry.AtomRegistry,
    input: { readonly state: PullRequestListState },
  ) => Promise<readonly PullRequestListEntry[]>;
  readonly detail: (
    registry: AtomRegistry.AtomRegistry,
    reference: PullRequestRef,
  ) => Promise<PullRequestDetail>;
  readonly checks: (
    registry: AtomRegistry.AtomRegistry,
    reference: PullRequestRef,
  ) => Promise<PullRequestChecks | null>;
  readonly runAction: (
    registry: AtomRegistry.AtomRegistry,
    input: PullRequestActionInput,
  ) => Promise<void>;
  readonly activity: (
    registry: AtomRegistry.AtomRegistry,
    reference: PullRequestRef,
  ) => Promise<PullRequestActivity>;
  /** Null when the pull request is in no stack. */
  readonly stack: (
    registry: AtomRegistry.AtomRegistry,
    reference: PullRequestRef,
  ) => Promise<PullRequestStack | null>;
  /** The first slice of the change. */
  readonly diff: (
    reference: PullRequestRef,
  ) => Atom.Atom<AsyncResult.AsyncResult<PullRequestDiffResult, unknown>>;
  readonly submitReview: (
    registry: AtomRegistry.AtomRegistry,
    input: PullRequestSubmitReviewInput,
  ) => Promise<void>;
  /** Prepares a worktree on the pull request's branch and creates a thread there. */
  readonly startThread: (
    registry: AtomRegistry.AtomRegistry,
    entry: PullRequestListEntry,
    source: {
      readonly modelSelection: ModelSelection;
      readonly runtimeMode: RuntimeMode;
      readonly workspaceRoot: (projectId: ProjectId) => string | null;
    },
  ) => Promise<ThreadId>;
}

/** Server settings and provider setup. Every call rejects with the server's failure. */
export interface TuiProviderSetup {
  readonly updateSettings: (
    registry: AtomRegistry.AtomRegistry,
    patch: ServerSettingsPatch,
    mutation?: ProviderInstanceMutation,
  ) => Promise<void>;
  /** Re-checks one provider now, including its models. */
  readonly refresh: (
    registry: AtomRegistry.AtomRegistry,
    instanceId: ProviderInstanceId,
  ) => Promise<void>;
  readonly authState: (
    instanceId: ProviderInstanceId,
  ) => Atom.Atom<AsyncResult.AsyncResult<ProviderAuthState, unknown>>;
  readonly startAuth: (
    registry: AtomRegistry.AtomRegistry,
    input: ProviderAuthStartInput,
  ) => Promise<void>;
  readonly respondAuth: (
    registry: AtomRegistry.AtomRegistry,
    input: ProviderAuthRespondInput,
  ) => Promise<void>;
  readonly completeAuth: (
    registry: AtomRegistry.AtomRegistry,
    input: ProviderAuthCompleteInput,
  ) => Promise<void>;
  readonly cancelAuth: (
    registry: AtomRegistry.AtomRegistry,
    input: ProviderAuthCancelInput,
  ) => Promise<void>;
  readonly logout: (
    registry: AtomRegistry.AtomRegistry,
    instanceId: ProviderInstanceId,
  ) => Promise<void>;
  readonly installState: (
    instanceId: ProviderInstanceId,
  ) => Atom.Atom<AsyncResult.AsyncResult<ProviderInstallState, unknown>>;
  readonly startInstall: (
    registry: AtomRegistry.AtomRegistry,
    instanceId: ProviderInstanceId,
  ) => Promise<void>;
  readonly cancelInstall: (
    registry: AtomRegistry.AtomRegistry,
    input: ProviderInstallCancelInput,
  ) => Promise<void>;
  readonly update: (
    registry: AtomRegistry.AtomRegistry,
    input: ServerProviderUpdateInput,
  ) => Promise<void>;
}

export interface ProviderRefreshTarget {
  readonly instanceId: ProviderInstanceId;
  readonly cwd: string | null;
}

/** What agents used, and what their accounts have left. */
export interface TuiUsage {
  readonly presentations: Atom.Atom<LimitPresentations>;
  /** Asks the providers again. `fresh` also asks those that are only read now and then. */
  readonly refreshLimits: (registry: AtomRegistry.AtomRegistry, fresh: boolean) => Promise<void>;
  readonly summary: (
    registry: AtomRegistry.AtomRegistry,
    input: UsageSummaryInput,
  ) => Promise<UsageSummary>;
  /** Lets the server read these agents' history. */
  readonly allowAccess: (
    registry: AtomRegistry.AtomRegistry,
    requests: readonly UsageAccessRequest[],
  ) => Promise<void>;
}

/** A thread's folder: its live Git status, and what can be done with it. */
export interface TuiWorkspace {
  readonly status: (cwd: string) => Atom.Atom<VcsStatusResult | null>;
  readonly settings: Atom.Atom<ServerSettings | null>;
  /** Empty when the folder is on another computer. */
  readonly editors: Atom.Atom<readonly EditorId[]>;
  readonly openIn: (
    registry: AtomRegistry.AtomRegistry,
    input: { readonly cwd: string; readonly editor: EditorId },
  ) => Promise<void>;
  /** Starts a project action in a terminal of the thread. */
  readonly runScript: (
    registry: AtomRegistry.AtomRegistry,
    input: {
      readonly threadId: ThreadId;
      readonly terminalId: string;
      readonly projectRoot: string;
      readonly worktreePath: string | null;
      readonly script: ProjectScript;
    },
  ) => Promise<void>;
}

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export interface TuiClient {
  readonly session?: TuiSessionState;
  /** Absent where nothing should look for updates, such as in tests. */
  readonly updates?: SelfUpdate;
  /** Absent where the app stays on one server, such as one it started itself. */
  readonly machines?: TuiMachines;
  /** Kept apart from `session`, which the message being written on home does not have. */
  readonly rememberAttennaModel?: (selection: ModelSelection) => void;
  /** Runs a shell command here. Absent when the threads' folders are on another computer. */
  readonly runLocalCommand?: RunLocalCommand;
  /** Absent on servers that speak the older protocol. */
  readonly git?: TuiGit;
  /** Absent on servers that speak the older protocol. */
  readonly usage?: TuiUsage;
  /** Absent on servers that speak the older protocol. */
  readonly workspace?: TuiWorkspace;
  /** Absent on servers that speak the older protocol. */
  readonly pullRequests?: TuiPullRequests;
  /** A new thread with this thread's history up to the run. Absent on the older protocol. */
  readonly forkThreadFromRun?: (
    registry: AtomRegistry.AtomRegistry,
    input: { readonly sourceThreadId: ThreadId; readonly runId: string; readonly title: string },
  ) => Promise<ThreadId | null>;
  /** What a tool call printed or changed, which the server leaves out of the thread itself. */
  readonly toolDetail?: (
    registry: AtomRegistry.AtomRegistry,
    threadId: ThreadId,
    itemId: string,
  ) => Promise<string | null>;
  /** What a running command prints, for as long as it is on screen. */
  readonly commandOutput?: (
    threadId: ThreadId,
    itemId: TurnItemId,
  ) => Atom.Atom<AsyncResult.AsyncResult<CommandOutputView, unknown>>;
  /** The bytes of a picture in the conversation. Rejects when it is gone or too large. */
  readonly loadImage?: (
    registry: AtomRegistry.AtomRegistry,
    threadId: ThreadId,
    image: TranscriptImage,
  ) => Promise<Uint8Array>;
  /** Waits this long after a keystroke before searching. Tests set it to 0. */
  readonly pathSearchDebounceMs?: number;
  /** Files and folders under a directory, best matches first. Rejects when the search failed. */
  readonly searchProjectEntries: (
    registry: AtomRegistry.AtomRegistry,
    input: ProjectSearchEntriesInput,
  ) => Promise<ProjectSearchEntriesResult>;
  readonly writeProjectFile: (
    registry: AtomRegistry.AtomRegistry,
    input: ProjectWriteFileInput,
  ) => Promise<boolean>;
  /** Creates a thread like the source that starts on the plan. Null if either step failed. */
  readonly implementPlanInNewThread: (
    registry: AtomRegistry.AtomRegistry,
    source: PlanSourceThread,
    plan: TuiProposedPlan,
  ) => Promise<ThreadId | null>;
  /** Rejects with the server's failure, which never echoes the secret. */
  readonly answerSecretRequest: (
    registry: AtomRegistry.AtomRegistry,
    input: SecretRequestAnswerInput,
  ) => Promise<void>;
  readonly resolvePullRequest: (
    registry: AtomRegistry.AtomRegistry,
    target: { readonly cwd: string; readonly branch: string | null },
  ) => Promise<GitResolvedPullRequest>;
  readonly diffs: Pick<
    ReturnType<typeof createOrchestrationEnvironmentAtoms>,
    "fullThreadDiff" | "turnDiff"
  >;
  readonly review: Pick<ReturnType<typeof createReviewEnvironmentAtoms>, "diffPreview">;
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly httpOrigin: string;
  readonly shell: Atom.Atom<TuiShellState>;
  readonly connection: Atom.Atom<SupervisorConnectionState>;
  readonly thread: (threadId: ThreadId) => Atom.Atom<TuiThreadState>;
  readonly retry: (registry: AtomRegistry.AtomRegistry) => Promise<void>;
  readonly loadOlder: (registry: AtomRegistry.AtomRegistry, threadId: ThreadId) => boolean;
  readonly actions: ThreadInteractions;
  readonly newThreads: NewThreadActions;
  readonly newProjects: NewProjectActions;
  /** Conversations that belong to no project. Absent on servers that speak the older protocol. */
  readonly scratch?: {
    /** The folder their project sits on, or null when the server has none. */
    readonly root: Atom.Atom<string | null>;
    /** Finds or creates that project. Null when the server cannot. */
    readonly ensure: (registry: AtomRegistry.AtomRegistry) => Promise<ProjectId | null>;
  };
  readonly threadManagement: ThreadManagementActions;
  /** What the server supports. Empty until its descriptor loads, so features stay hidden. */
  readonly threadCapabilities: Atom.Atom<ExecutionEnvironmentCapabilities>;
  readonly archivedThreads: Atom.Atom<{
    readonly status: "loading" | "live" | "error";
    readonly threads: readonly TuiThreadShell[];
  }>;
  readonly refreshArchivedThreads: (registry: AtomRegistry.AtomRegistry) => void;
  readonly threadSearch: (query: string) => Atom.Atom<{
    readonly matches: readonly OrchestrationThreadSearchMatch[];
    readonly loading: boolean;
    readonly failed: boolean;
  }>;
  readonly settings: Atom.Atom<ServerSettings | null>;
  readonly providers: Atom.Atom<ProviderCatalog>;
  readonly providerSetup: TuiProviderSetup;
  readonly terminals?: ReturnType<typeof createTerminalEnvironmentAtoms>;
  /** The target is a thread, or the provider and folder a new thread would use. */
  readonly refreshProvider: (
    registry: AtomRegistry.AtomRegistry,
    target: ThreadId | ProviderRefreshTarget,
    models: boolean,
  ) => Promise<boolean>;
}

const NO_CAPABILITIES: ExecutionEnvironmentCapabilities = { repositoryIdentity: false };

const unsupported = () =>
  Effect.fail(
    new ConnectionBlockedError({
      reason: "unsupported",
      detail: "Manage connections through the TUI command line.",
    }),
  );
const readOnlyCatalog = (
  operation: "register-connection" | "remove-connection" | "set-connection-enabled",
) =>
  Effect.fail(
    new ConnectionPersistenceError({
      operation,
      message: "This TUI session owns one command-line-selected connection.",
    }),
  );

function platformLayer() {
  return Layer.mergeAll(
    Layer.mergeAll(Digest.layerWebCrypto, Signature.layerWebCrypto).pipe(
      Layer.provideMerge(SecureRandom.layerWebCrypto),
    ),
    Layer.succeed(ConnectionTargetStore, {
      list: Effect.succeed([]),
      listDisabled: Effect.succeed([]),
      listRemoved: Effect.succeed([]),
      listPinned: Effect.succeed([]),
      listLastConnectedRoutes: Effect.succeed(new Map()),
    }),
    Layer.succeed(ConnectionRegistrationStore, {
      register: () => readOnlyCatalog("register-connection"),
      setRoutes: () => readOnlyCatalog("register-connection"),
      remove: () => readOnlyCatalog("remove-connection"),
      setEnabled: () => readOnlyCatalog("set-connection-enabled"),
      // Bookkeeping for a multi-connection catalog, which a TUI session does not keep.
      forgetRemoved: Effect.void,
      setPinned: () => Effect.void,
      setLastConnectedRoute: () => Effect.void,
    }),
    Layer.succeed(ProfileStore.ConnectionProfileStore, {
      get: () => Effect.succeedNone,
      put: unsupported,
      remove: unsupported,
    }),
    Layer.succeed(CredentialStore.ConnectionCredentialStore, {
      get: () => Effect.succeedNone,
      put: unsupported,
      remove: unsupported,
    }),
    Layer.succeed(SshEnvironmentGateway, {
      prepare: unsupported,
      provision: unsupported,
      disconnect: unsupported,
    }),
    Layer.succeed(EnvironmentCacheStore, {
      loadShell: () => Effect.succeedNone,
      saveShell: () => Effect.void,
      loadThread: () => Effect.succeedNone,
      saveThread: () => Effect.void,
      removeThread: () => Effect.void,
      loadServerConfig: () => Effect.succeedNone,
      saveServerConfig: () => Effect.void,
      loadVcsRefs: () => Effect.succeedNone,
      saveVcsRefs: () => Effect.void,
      removeVcsRefs: () => Effect.void,
      clearVcsRefs: () => Effect.void,
      clear: () => Effect.void,
    }),
    Connectivity.layer({ status: Effect.succeed("online"), changes: Stream.never }),
    Wakeups.layer({ changes: Stream.never }),
  );
}

/** A server on this computer sees the same folders this terminal does. */
const isLoopbackOrigin = (origin: string) =>
  ["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname);

export function createTuiClient(
  environment: Pick<ReattachedAuthenticatedTuiEnvironment, "readiness" | "bearer">,
  session?: TuiSessionState,
): TuiClient {
  const { descriptor, httpBaseUrl } = environment.readiness;
  const environmentId = descriptor.environmentId;
  const protocolVersion = tuiProtocolVersion(descriptor);
  const target = new PrimaryConnectionTarget({
    environmentId,
    label: descriptor.label,
    httpBaseUrl,
    wsBaseUrl: deriveWsBaseUrl(httpBaseUrl),
  });
  const http = layerRemoteHttpClient(globalThis.fetch).pipe(
    Layer.provideMerge(Layer.succeed(FetchHttpClient.RequestInit, { redirect: "error" })),
  );
  const connections = Connection.layerWithResolver(
    {
      prepareForUpdate: unsupported,
      prepare: Effect.fn("tui.client.prepare")(function* (entry) {
        if (entry.target.environmentId !== environmentId)
          return yield* environmentMismatchError({
            expected: environmentId,
            actual: entry.target.environmentId,
          });
        const current = yield* fetchRemoteEnvironmentDescriptor({ httpBaseUrl }).pipe(
          Effect.mapError(mapRemoteEnvironmentError),
        );
        const incompatible = tuiProtocolCompatibilityError(current);
        if (incompatible) return yield* incompatible;
        if (tuiProtocolVersion(current) !== protocolVersion)
          return yield* new ConnectionBlockedError({
            reason: "unsupported",
            detail: t("The server protocol changed. Restart the TUI to reconnect."),
          });
        if (current.environmentId !== environmentId)
          return yield* environmentMismatchError({
            expected: environmentId,
            actual: current.environmentId,
          });
        return yield* environment.bearer
          .use((token) =>
            Effect.gen(function* () {
              const socketUrl = yield* resolveRemoteWebSocketConnectionUrl({
                httpBaseUrl,
                wsBaseUrl: target.wsBaseUrl,
                bearerToken: token,
                clientMetadata: { label: "Anacode", deviceType: "bot", surface: "cli" },
                connectionMethod: "direct",
              }).pipe(Effect.mapError(mapRemoteEnvironmentError));
              return {
                environmentId,
                label: current.label,
                httpBaseUrl,
                socketUrl: appendTuiProtocol(socketUrl, protocolVersion),
                httpAuthorization: { _tag: "Bearer" as const, token },
                target,
              };
            }),
          )
          .pipe(
            Effect.catchTags({
              TuiBearerSessionClearedError: () =>
                Effect.fail(
                  new ConnectionBlockedError({
                    reason: "authentication",
                    detail: t(
                      "The saved credential is unavailable. Pair again through the command line.",
                    ),
                  }),
                ),
            }),
          );
      }, Effect.provide(http)),
    },
    protocolVersion === 1 ? { protocolClient: makeV1ProtocolClient } : {},
  );
  const started = Layer.effectDiscard(
    Effect.gen(function* () {
      const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
      yield* registry.start;
      yield* registry.reconcilePlatform([new PrimaryConnectionRegistration({ target })]);
    }),
  ).pipe(Layer.provideMerge(connections));
  const runtime = Atom.runtime(
    ClientState.layer().pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          ShellSnapshotLoader.layer,
          BoundedThreadSnapshotLoader.layer,
          ThreadHistoryController.layer,
          PullRequestDiffLoader.layer,
        ),
      ),
      Layer.provideMerge(started),
      Layer.provideMerge(platformLayer()),
      Layer.provideMerge(http),
      Layer.provide(
        Layer.succeed(Socket.WebSocketConstructor, (url) => new globalThis.WebSocket(url)),
      ),
      Layer.provideMerge(Logger.layer([])),
    ),
  );
  const catalog = createEnvironmentCatalogAtoms(runtime);
  const shell = createEnvironmentShellAtoms(runtime);
  const legacy = protocolVersion === 1 ? createV1State(runtime, environmentId) : undefined;
  const shellValue =
    legacy?.shell ??
    Atom.make((get) => presentShellState(get(shell.stateValueAtom(environmentId))));
  const sessions = createEnvironmentSessionAtoms(runtime);
  const server = createServerEnvironmentAtoms(runtime, {
    initialConfigValueAtom: sessions.initialConfigValueAtom,
  });
  const providers = Atom.make<ProviderCatalog>((get) => {
    const result = get(server.configProjection({ environmentId, input: {} }));
    const projection = Option.getOrNull(AsyncResult.value(result));
    const config = get(server.configValueAtom(environmentId));
    return {
      providers: config?.providers ?? [],
      status: AsyncResult.isFailure(result)
        ? "error"
        : projection?.source === "live"
          ? "live"
          : "loading",
    };
  }).pipe(Atom.keepAlive);
  const threads = createEnvironmentThreadStateAtoms(runtime);
  const terminals = createTerminalEnvironmentAtoms(runtime);
  const v2Orchestration = createOrchestrationEnvironmentAtoms(runtime);
  const orchestration = legacy?.orchestration ?? v2Orchestration;
  const archivedSnapshot: Atom.Atom<AsyncResult.AsyncResult<readonly TuiThreadShell[], unknown>> =
    legacy
      ? Atom.map(
          legacy.orchestration.archivedShellSnapshot({ environmentId, input: {} }),
          (result) => AsyncResult.map(result, (snapshot) => snapshot.threads),
        )
      : Atom.map(v2Orchestration.archivedShellSnapshot({ environmentId, input: {} }), (result) =>
          AsyncResult.map(result, (snapshot) => snapshot.threads.map(presentShell)),
        );
  const archivedThreads = Atom.make((get) => {
    const result = get(archivedSnapshot);
    return {
      status: AsyncResult.isFailure(result)
        ? ("error" as const)
        : AsyncResult.isSuccess(result)
          ? ("live" as const)
          : ("loading" as const),
      threads: Option.getOrNull(AsyncResult.value(result)) ?? [],
    };
  }).pipe(Atom.keepAlive);
  const emptyThreadSearch = Atom.make({
    matches: [] as readonly OrchestrationThreadSearchMatch[],
    loading: false,
    failed: false,
  });
  const threadSearch = Atom.family((query: string) => {
    const normalized = query.trim().slice(0, 200);
    if (normalized.length < 2) return emptyThreadSearch;
    const resultAtom = orchestration.threadSearch({
      environmentId,
      input: { query: normalized, limit: 50 },
    });
    return Atom.make((get) => {
      const result = get(resultAtom);
      return {
        matches: Option.getOrNull(AsyncResult.value(result))?.matches ?? [],
        loading: result.waiting,
        failed: AsyncResult.isFailure(result),
      };
    });
  });
  const thread =
    legacy?.thread ??
    Atom.family((threadId: ThreadId) =>
      Atom.make((get) => {
        const result = get(threads.stateAtom(environmentId, threadId));
        if (AsyncResult.isFailure(result))
          return {
            ...presentThreadState(EMPTY_ENVIRONMENT_THREAD_STATE),
            error: Option.some(t("Could not load this thread.")),
          };
        return presentThreadState(
          Option.getOrElse(AsyncResult.value(result), () => EMPTY_ENVIRONMENT_THREAD_STATE),
        );
      }),
    );
  const connection = Atom.make((get) => {
    const result = get(catalog.stateAtom(environmentId));
    return AsyncResult.isFailure(result)
      ? { ...AVAILABLE_CONNECTION_STATE, phase: "blocked" as const }
      : Option.getOrElse(AsyncResult.value(result), () => AVAILABLE_CONNECTION_STATE);
  });
  const command = createEnvironmentCommand(runtime, {
    label: "tui.thread.command",
    execute: Effect.fn("tui.thread.command")(function* (input: TuiCommand) {
      if (protocolVersion === 1) yield* executeV1Command(input);
      else yield* executeTuiCommand(input);
    }),
  });
  const turnItem = createEnvironmentRpcCommand(runtime, {
    label: "tui.turn-item",
    tag: ORCHESTRATION_V2_WS_METHODS.getTurnItem,
  });
  const loadHistory = createEnvironmentCommand(runtime, {
    label: "tui.load-history",
    execute: (threadId: ThreadId) =>
      Effect.flatMap(ThreadHistoryController.ThreadHistoryController, (controller) =>
        controller.loadEarlier(environmentId, threadId),
      ),
  });
  const createWorktree = createEnvironmentRpcCommand(runtime, {
    label: "tui.create-worktree",
    tag: WS_METHODS.vcsCreateWorktree,
  });
  const vcs = createVcsEnvironmentAtoms(runtime);
  const vcsActions = createVcsActionManager(runtime);
  const gitFailure = (result: { readonly cause: Cause.Cause<unknown> }, fallback: string) => {
    const failure = Cause.squash(result.cause);
    return new Error(failure instanceof Error && failure.message ? failure.message : fallback);
  };
  const git: TuiGit = {
    actionState: (cwd) => vcsActions.stateAtom({ environmentId, cwd }),
    status: async (registry, cwd) => {
      const result = await runCommand(registry, refreshVcsStatus, {
        environmentId,
        input: { cwd },
      });
      if (AsyncResult.isFailure(result))
        throw gitFailure(result, t("Could not read the Git status."));
      if (!AsyncResult.isSuccess(result) || "omitted" in result.value)
        throw new Error(t("Could not read the Git status."));
      return result.value;
    },
    run: async (registry, target, input) => {
      const result = await runCommand(
        registry,
        vcsActions.runStackedAction({ environmentId, cwd: target.cwd }),
        {
          ...input,
          actionId: Hex.encode(globalThis.crypto.getRandomValues(new Uint8Array(16))),
          threadId: target.threadId,
          projectId: target.projectId,
        },
      );
      if (AsyncResult.isFailure(result)) throw gitFailure(result, t("The Git action failed."));
      if (!AsyncResult.isSuccess(result)) throw new Error(t("The Git action failed."));
      return result.value as GitRunStackedActionResult;
    },
    removeWorktree: async (registry, input) => {
      const result = await runCommand(registry, vcs.removeWorktree, { environmentId, input });
      if (AsyncResult.isFailure(result))
        throw gitFailure(result, t("Could not remove the worktree."));
    },
    pull: async (registry, cwd) => {
      const result = await runCommand(registry, vcs.pull, { environmentId, input: { cwd } });
      if (AsyncResult.isFailure(result)) throw gitFailure(result, t("Could not pull."));
      if (!AsyncResult.isSuccess(result)) throw new Error(t("Could not pull."));
      return result.value;
    },
    listRefs: async (registry, cwd) => {
      const result = await runCommand(registry, listRefs, {
        environmentId,
        input: { cwd, refKind: "all", limit: 200 },
      });
      if (AsyncResult.isFailure(result)) throw gitFailure(result, t("Could not list branches."));
      if (!AsyncResult.isSuccess(result)) throw new Error(t("Could not list branches."));
      return result.value.refs;
    },
    switchRef: async (registry, input) => {
      const result = await runCommand(registry, vcs.switchRef, { environmentId, input });
      if (AsyncResult.isFailure(result)) throw gitFailure(result, t("Could not switch branch."));
      if (!AsyncResult.isSuccess(result)) throw new Error(t("Could not switch branch."));
      return result.value.refName ?? null;
    },
    createRef: async (registry, input) => {
      const result = await runCommand(registry, vcs.createRef, {
        environmentId,
        input: { ...input, switchRef: true },
      });
      if (AsyncResult.isFailure(result))
        throw gitFailure(result, t("Could not create the branch."));
      if (!AsyncResult.isSuccess(result)) throw new Error(t("Could not create the branch."));
      return result.value.refName;
    },
  };
  const readUsage = createEnvironmentRpcCommand(runtime, {
    label: "tui.usage-summary",
    tag: WS_METHODS.serverGetUsageSummary,
  });
  const usage: TuiUsage = {
    presentations: Atom.make(
      (get): LimitPresentations =>
        new Map([
          [
            environmentId,
            {
              entry: { target: { label: descriptor.label } },
              serverConfig: get(server.configValueAtom(environmentId)),
            },
          ],
        ]),
    ),
    refreshLimits: async (registry, fresh) => {
      const result = await runCommand(registry, server.refreshProviders, {
        environmentId,
        input: { limitsOnly: true, fresh },
      });
      if (AsyncResult.isFailure(result)) throw Cause.squash(result.cause);
    },
    summary: async (registry, input) => {
      const modelFilter = registry.get(server.settingsValueAtom(environmentId))?.usageModelFilter;
      return settled(
        await runCommand(registry, readUsage, {
          environmentId,
          input: usageSummaryInput(input, modelFilter),
        }),
        t("Could not read the usage."),
      );
    },
    allowAccess: async (registry, requests) => {
      for (const { instanceId, driver } of requests) {
        const settings = registry.get(server.settingsValueAtom(environmentId));
        // A save rewrites the whole instance, so without its settings it would lose them.
        if (!settings) throw new Error(t("The settings have not loaded yet."));
        const result = await runCommand(registry, server.updateSettings, {
          environmentId,
          input: {
            patch: {},
            providerInstanceMutation: {
              operation: "upsert",
              instanceId,
              instance: withProviderUsageAccess(
                settings.providerInstances[instanceId],
                driver,
                "allowed",
              ),
            },
          },
        });
        if (AsyncResult.isFailure(result)) throw Cause.squash(result.cause);
      }
    },
  };
  const openInEditor = createEnvironmentRpcCommand(runtime, {
    label: "tui.open-in-editor",
    tag: WS_METHODS.shellOpenInEditor,
  });
  const local = isLoopbackOrigin(httpBaseUrl);
  const workspace: TuiWorkspace = {
    status: Atom.family((cwd: string) =>
      Atom.map(vcs.status({ environmentId, input: { cwd } }), (result) =>
        Option.getOrNull(AsyncResult.value(result)),
      ),
    ),
    settings: server.settingsValueAtom(environmentId),
    editors: Atom.make((get) =>
      local ? (get(server.configValueAtom(environmentId))?.availableEditors ?? []) : [],
    ),
    openIn: async (registry, input) => {
      const result = await runCommand(registry, openInEditor, { environmentId, input });
      if (AsyncResult.isFailure(result)) throw Cause.squash(result.cause);
    },
    runScript: async (registry, { threadId, terminalId, projectRoot, worktreePath, script }) => {
      const opened = await runCommand(registry, terminals.open, {
        environmentId,
        input: {
          threadId,
          terminalId,
          cwd: worktreePath ?? projectRoot,
          worktreePath,
          env: projectScriptRuntimeEnv({ project: { cwd: projectRoot }, worktreePath }),
          stopOnSettle: script.stopOnSettle ?? false,
        },
      });
      if (AsyncResult.isFailure(opened)) throw Cause.squash(opened.cause);
      const written = await runCommand(registry, terminals.write, {
        environmentId,
        input: { threadId, terminalId, data: projectScriptTerminalInput(script.command) },
      });
      if (AsyncResult.isFailure(written)) throw Cause.squash(written.cause);
    },
  };
  const pullRequestList = createEnvironmentRpcCommand(runtime, {
    label: "tui.pull-requests.list",
    tag: WS_METHODS.pullRequestsList,
  });
  const pullRequestDetail = createEnvironmentRpcCommand(runtime, {
    label: "tui.pull-requests.detail",
    tag: WS_METHODS.pullRequestsDetail,
  });
  const pullRequestChecks = createEnvironmentRpcCommand(runtime, {
    label: "tui.pull-requests.checks",
    tag: WS_METHODS.pullRequestsChecks,
  });
  const pullRequestAction = createEnvironmentRpcCommand(runtime, {
    label: "tui.pull-requests.run-action",
    tag: WS_METHODS.pullRequestsRunAction,
  });
  const pullRequestActivity = createEnvironmentRpcCommand(runtime, {
    label: "tui.pull-requests.activity",
    tag: WS_METHODS.pullRequestsActivity,
  });
  const pullRequestStack = createEnvironmentRpcCommand(runtime, {
    label: "tui.pull-requests.stack",
    tag: WS_METHODS.pullRequestsStack,
  });
  const pullRequestReview = createEnvironmentRpcCommand(runtime, {
    label: "tui.pull-requests.submit-review",
    tag: WS_METHODS.pullRequestsSubmitReview,
  });
  const pullRequestEnvironment = createPullRequestEnvironmentAtoms(runtime);
  const preparePullRequestThread = createEnvironmentRpcCommand(runtime, {
    label: "tui.pull-requests.prepare-thread",
    tag: WS_METHODS.gitPreparePullRequestThread,
  });
  const settled = <A>(result: AsyncResult.AsyncResult<A, unknown>, fallback: string): A => {
    if (AsyncResult.isSuccess(result)) return result.value;
    if (AsyncResult.isFailure(result)) throw gitFailure(result, fallback);
    throw new Error(fallback);
  };
  const pullRequests: TuiPullRequests = {
    list: async (registry, input) =>
      settled(
        await runCommand(registry, pullRequestList, { environmentId, input }),
        t("Could not list pull requests."),
      ).entries,
    detail: async (registry, input) =>
      settled(
        await runCommand(registry, pullRequestDetail, { environmentId, input }),
        t("Could not read this pull request."),
      ),
    checks: async (registry, input) =>
      settled(
        await runCommand(registry, pullRequestChecks, { environmentId, input }),
        t("Could not read the checks."),
      ),
    runAction: async (registry, input) => {
      settled(
        await runCommand(registry, pullRequestAction, { environmentId, input }),
        t("The pull request action failed."),
      );
    },
    activity: async (registry, input) =>
      settled(
        await runCommand(registry, pullRequestActivity, { environmentId, input }),
        t("Could not read the conversation."),
      ),
    stack: async (registry, input) =>
      settled(
        await runCommand(registry, pullRequestStack, { environmentId, input }),
        t("Could not read the stack."),
      ),
    diff: (input) => pullRequestEnvironment.diff({ environmentId, input }),
    submitReview: async (registry, input) => {
      settled(
        await runCommand(registry, pullRequestReview, { environmentId, input }),
        t("The review was not submitted."),
      );
    },
    startThread: async (registry, entry, source) => {
      const cwd = source.workspaceRoot(entry.projectId);
      if (!cwd) throw new Error(t("This pull request's project is not in this environment."));
      const prepared = settled(
        await runCommand(registry, preparePullRequestThread, {
          environmentId,
          input: { cwd, reference: entry.url, mode: "worktree" },
        }),
        t("Could not prepare a worktree for this pull request."),
      );
      const threadId = ThreadId.make(
        Hex.encode(globalThis.crypto.getRandomValues(new Uint8Array(16))),
      );
      settled(
        await runCommand(registry, command, {
          environmentId,
          input: {
            type: "thread.create",
            commandId: CommandId.make(
              Hex.encode(globalThis.crypto.getRandomValues(new Uint8Array(16))),
            ),
            threadId,
            projectId: entry.projectId,
            title: `#${entry.number} ${entry.title}`.slice(0, 80),
            modelSelection: source.modelSelection,
            runtimeMode: source.runtimeMode,
            interactionMode: "default",
            branch: prepared.branch,
            worktreePath: prepared.worktreePath,
            createdAt: DateTime.formatIso(DateTime.nowUnsafe()),
          },
        }),
        t("The thread was not created."),
      );
      return threadId;
    },
  };
  const searchProjectEntries = createEnvironmentRpcCommand(runtime, {
    label: "tui.search-project-entries",
    tag: WS_METHODS.projectsSearchEntries,
  });
  const writeProjectFile = createEnvironmentRpcCommand(runtime, {
    label: "tui.write-project-file",
    tag: WS_METHODS.projectsWriteFile,
  });
  const listRefs = createEnvironmentRpcCommand(runtime, {
    label: "tui.recover-worktree",
    tag: WS_METHODS.vcsListRefs,
  });
  const resolvePullRequest = createEnvironmentRpcCommand(runtime, {
    label: "tui.resolve-pull-request",
    tag: WS_METHODS.gitResolvePullRequest,
  });
  const refreshVcsStatus = createEnvironmentRpcCommand(runtime, {
    label: "tui.pr-branch-status",
    tag: WS_METHODS.vcsRefreshStatus,
  });
  const browseFilesystem = createEnvironmentRpcCommand(runtime, {
    label: "tui.browse-filesystem",
    tag: WS_METHODS.filesystemBrowse,
  });
  const startProjectClone = createEnvironmentRpcCommand(runtime, {
    label: "tui.start-project-clone",
    tag: WS_METHODS.projectCloneStart,
  });
  const cloneRepository = createEnvironmentRpcCommand(runtime, {
    label: "tui.clone-repository",
    tag: WS_METHODS.sourceControlCloneRepository,
  });
  const projectCloneTracking = Atom.make(
    (get) =>
      get(server.configValueAtom(environmentId))?.environment.capabilities.projectCloneTracking ===
      true,
  );
  const threadCapabilities = Atom.make(
    (get): ExecutionEnvironmentCapabilities =>
      get(server.configValueAtom(environmentId))?.environment.capabilities ?? NO_CAPABILITIES,
  );
  const scratchRoot = Atom.make(
    (get) => get(server.configValueAtom(environmentId))?.scratchWorkspaceRoot ?? null,
  );
  const ensureScratch = createEnvironmentRpcCommand(runtime, {
    label: "tui.ensure-scratch",
    tag: WS_METHODS.projectsEnsureScratch,
  });
  const launchThread = createEnvironmentRpcCommand(runtime, {
    label: "tui.launch-thread",
    tag: ORCHESTRATION_V2_WS_METHODS.launchThread,
  });
  const newThreads = makeNewThreadActions({
    shell: shellValue,
    connection,
    providers,
    dispatch: async (registry, input) => {
      const project = Option.getOrNull(registry.get(shellValue).snapshot)?.projects.find(
        (item) => item.id === input.projectId,
      );
      if (
        protocolVersion === 1 ||
        !project ||
        !isScratchProject(project, registry.get(scratchRoot))
      )
        return AsyncResult.isSuccess(await runCommand(registry, command, { environmentId, input }));
      // Only a launch gives a conversation without a project a folder of its own.
      return AsyncResult.isSuccess(
        await runCommand(registry, launchThread, {
          environmentId,
          input: {
            commandId: input.commandId!,
            creationSource: "web",
            threadId: input.threadId,
            projectId: input.projectId,
            title: input.title,
            modelSelection: input.modelSelection,
            runtimeMode: input.runtimeMode,
            interactionMode: input.interactionMode,
            workspaceStrategy: { type: "root" },
          },
        }),
      );
    },
    createWorktree: async (registry, input) => {
      const result = await runCommand(registry, createWorktree, {
        environmentId,
        input: { ...input, path: null },
      });
      if (!AsyncResult.isSuccess(result)) throw new Error("Worktree creation was not confirmed.");
      return result.value.worktree;
    },
    recoverWorktree: async (registry, input) => {
      let cursor: number | undefined;
      for (let page = 0; page < 100; page += 1) {
        const result = await runCommand(registry, listRefs, {
          environmentId,
          input: {
            cwd: input.cwd,
            query: input.newRefName!,
            refKind: "local",
            refresh: true,
            limit: 100,
            ...(cursor === undefined ? {} : { cursor }),
          },
        });
        if (!AsyncResult.isSuccess(result))
          throw new Error("Could not verify the previous worktree request.");
        const branch = result.value.refs.find(
          (ref) => ref.name === input.newRefName && ref.isRemote !== true,
        );
        if (branch) {
          if (!branch.worktreePath)
            throw new Error("The creation branch exists without an attached worktree.");
          return { refName: branch.name, path: branch.worktreePath };
        }
        if (result.value.nextCursor === null) return null;
        cursor = result.value.nextCursor;
      }
      throw new Error("Worktree recovery exceeded the bounded ref search.");
    },
  });
  const createAssetUrl = createEnvironmentRpcCommand(runtime, {
    label: "tui.restore-attachment-url",
    tag: WS_METHODS.assetsCreateUrl,
  });
  const createUploadUrl = createEnvironmentRpcCommand(runtime, {
    label: "tui.restore-attachment-upload",
    tag: WS_METHODS.attachmentsCreateUploadUrl,
  });
  const actions = makeThreadInteractions({
    ...(session ? { session } : {}),
    prepareRestoredAttachments: async (registry, attachments) => {
      const restored: (UploadChatImageAttachment | ChatAttachment)[] = [];
      for (const attachment of attachments) {
        if (attachment.type !== "image" && attachment.type !== "file")
          throw new Error("Unsupported attachment.");
        const result = await runCommand(registry, createAssetUrl, {
          environmentId,
          input: {
            resource: {
              _tag: "attachment",
              attachmentId: attachment.id,
              fileName: attachment.name,
              mimeType: attachment.mimeType,
            },
          },
        });
        if (!AsyncResult.isSuccess(result))
          throw new Error(`Could not restore attachment: ${attachment.name}`);
        const bytes = await Effect.runPromise(
          HttpClient.get(new URL(result.value.relativeUrl, httpBaseUrl)).pipe(
            Effect.flatMap(HttpClientResponse.filterStatusOk),
            Effect.flatMap((response) => response.arrayBuffer),
            Effect.provide(FetchHttpClient.layer),
            Effect.timeout("30 seconds"),
          ),
        );
        if (bytes.byteLength !== attachment.sizeBytes)
          throw new Error(`Attachment size changed: ${attachment.name}`);
        if (attachment.type === "image") {
          restored.push({
            type: "image",
            id: `tui-${Hex.encode(globalThis.crypto.getRandomValues(new Uint8Array(16)))}`,
            name: attachment.name,
            mimeType: attachment.mimeType,
            sizeBytes: bytes.byteLength,
            dataUrl: `data:${attachment.mimeType};base64,${Buffer.from(bytes).toString("base64")}`,
          });
        } else {
          const upload = await runCommand(registry, createUploadUrl, {
            environmentId,
            input: {
              type: "file",
              name: attachment.name,
              mimeType: attachment.mimeType,
              sizeBytes: bytes.byteLength,
            },
          });
          if (!AsyncResult.isSuccess(upload))
            throw new Error(`Could not prepare attachment: ${attachment.name}`);
          await Effect.runPromise(
            HttpClient.put(new URL(upload.value.relativeUrl, httpBaseUrl), {
              body: HttpBody.uint8Array(new Uint8Array(bytes), attachment.mimeType),
            }).pipe(
              Effect.flatMap(HttpClientResponse.filterStatusOk),
              Effect.provide(FetchHttpClient.layer),
              Effect.timeout("30 seconds"),
            ),
          );
          restored.push({ ...attachment, id: upload.value.attachmentId });
        }
      }
      return restored;
    },
    connection,
    thread,
    providers,
    shell: shellValue,
    dispatch: async (registry, input) =>
      AsyncResult.isSuccess(await runCommand(registry, command, { environmentId, input })),
  });
  const refreshArchivedThreads = (registry: AtomRegistry.AtomRegistry) => {
    if (legacy)
      registry.refresh(legacy.orchestration.archivedShellSnapshot({ environmentId, input: {} }));
    else registry.refresh(v2Orchestration.archivedShellSnapshot({ environmentId, input: {} }));
  };
  const threadManagement = makeThreadManagementActions({
    dispatch: async (registry, input) =>
      AsyncResult.isSuccess(await runCommand(registry, command, { environmentId, input })),
    refreshArchived: refreshArchivedThreads,
  });
  const newProjects = makeNewProjectActions({
    shell: shellValue,
    connection,
    projectCloneTracking,
    dispatch: async (registry, input) =>
      AsyncResult.isSuccess(await runCommand(registry, command, { environmentId, input })),
    browse: async (registry, partialPath) => {
      const result = await runCommand(registry, browseFilesystem, {
        environmentId,
        input: { partialPath },
      });
      if (!AsyncResult.isSuccess(result)) throw new Error(t("Could not browse that folder."));
      return result.value as FilesystemBrowseResult;
    },
    startClone: async (registry, input) =>
      AsyncResult.isSuccess(
        await runCommand(registry, startProjectClone, { environmentId, input }),
      ),
    cloneRepository: async (registry, input) => {
      const result = await runCommand(registry, cloneRepository, { environmentId, input });
      if (!AsyncResult.isSuccess(result)) throw new Error(t("Could not clone that repository."));
      return result.value;
    },
  });
  return {
    environmentId,
    label: descriptor.label,
    httpOrigin: httpBaseUrl,
    ...(session
      ? { rememberAttennaModel: (selection) => saveAttennaModel(session, selection) }
      : {}),
    ...(isLoopbackOrigin(httpBaseUrl) ? { runLocalCommand } : {}),
    shell: shellValue,
    connection,
    actions,
    newThreads,
    newProjects,
    ...(protocolVersion === 1
      ? {}
      : {
          scratch: {
            root: scratchRoot,
            ensure: async (registry: AtomRegistry.AtomRegistry) => {
              const result = await runCommand(registry, ensureScratch, {
                environmentId,
                input: {},
              });
              return AsyncResult.isSuccess(result) ? result.value.projectId : null;
            },
          },
        }),
    threadManagement,
    threadCapabilities,
    archivedThreads,
    refreshArchivedThreads,
    threadSearch,
    diffs: orchestration,
    review: createReviewEnvironmentAtoms(runtime),
    loadImage: async (registry, threadId, { source }) => {
      const { relativeUrl } = settled(
        await runCommand(registry, createAssetUrl, {
          environmentId,
          input: {
            resource:
              source.type === "attachment"
                ? {
                    _tag: "attachment",
                    attachmentId: source.attachment.id,
                    fileName: source.attachment.name,
                    mimeType: source.attachment.mimeType,
                  }
                : {
                    _tag: "media-file",
                    threadId,
                    path: source.path,
                    ...(source.relative ? { hostOnly: true as const } : {}),
                  },
          },
        }),
        t("Could not open this image."),
      );
      const bytes = await Effect.runPromise(
        HttpClient.get(new URL(relativeUrl, httpBaseUrl)).pipe(
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.flatMap((response) =>
            Number(response.headers["content-length"] ?? 0) > MAX_IMAGE_BYTES
              ? Effect.die(new Error(t("This image is too large to show.")))
              : response.arrayBuffer,
          ),
          Effect.provide(FetchHttpClient.layer),
          Effect.timeout("30 seconds"),
        ),
      );
      return new Uint8Array(bytes);
    },
    searchProjectEntries: async (registry, input) => {
      const result = await runCommand(registry, searchProjectEntries, { environmentId, input });
      if (!AsyncResult.isSuccess(result)) throw new Error(t("Could not search this project."));
      return result.value;
    },
    ...(legacy
      ? {}
      : {
          git,
          usage,
          workspace,
          pullRequests,
          commandOutput: (threadId, itemId) =>
            v2Orchestration.v2.commandOutput({ environmentId, input: { threadId, itemId } }),
          toolDetail: async (registry, threadId, itemId) => {
            const { item } = settled(
              await runCommand(registry, turnItem, {
                environmentId,
                input: { threadId, itemId: TurnItemId.make(itemId) },
              }),
              t("Could not load this tool call."),
            );
            return item === null ? null : turnItemText(item);
          },
          forkThreadFromRun: async (registry, { sourceThreadId, runId, title }) => {
            const targetThreadId = ThreadId.make(
              Hex.encode(globalThis.crypto.getRandomValues(new Uint8Array(16))),
            );
            const accepted = AsyncResult.isSuccess(
              await runCommand(registry, command, {
                environmentId,
                input: {
                  type: "thread.fork",
                  sourceThreadId,
                  targetThreadId,
                  runId: RunId.make(runId),
                  title,
                },
              }),
            );
            return accepted ? targetThreadId : null;
          },
        }),
    writeProjectFile: async (registry, input) =>
      AsyncResult.isSuccess(await runCommand(registry, writeProjectFile, { environmentId, input })),
    implementPlanInNewThread: async (registry, source, plan) => {
      const [create, start] = planThreadCommands(source, plan);
      const dispatched = async (input: TuiCommand) =>
        AsyncResult.isSuccess(await runCommand(registry, command, { environmentId, input }));
      return (await dispatched(create)) && (await dispatched(start)) ? create.threadId : null;
    },
    answerSecretRequest: async (registry, input) => {
      const result = await runCommand(registry, server.answerSecretRequest, {
        environmentId,
        input,
      });
      if (AsyncResult.isFailure(result)) throw Cause.squash(result.cause);
    },
    resolvePullRequest: async (registry, target) => {
      let branch = target.branch;
      if (!branch) {
        const status = await runCommand(registry, refreshVcsStatus, {
          environmentId,
          input: { cwd: target.cwd },
        });
        if (!AsyncResult.isSuccess(status) || "omitted" in status.value || !status.value.isRepo)
          throw new Error(t("Could not read this project's Git branch."));
        branch = status.value.refName;
      }
      if (!branch) throw new Error(t("This checkout has no branch (detached HEAD)."));
      const result = await runCommand(registry, resolvePullRequest, {
        environmentId,
        input: { cwd: target.cwd, reference: branch },
      });
      if (!AsyncResult.isSuccess(result))
        throw new Error(
          t`Could not find a PR for ${branch}. Check that it exists and the server is signed in to your Git host.`,
        );
      return result.value.pullRequest;
    },
    ...(session ? { session } : {}),
    settings: server.settingsValueAtom(environmentId),
    providers,
    providerSetup: makeProviderSetup(server, environmentId),
    terminals,
    refreshProvider: async (registry, target, models) => {
      if (registry.get(connection).phase !== "connected") return false;
      const resolve = (threadId: ThreadId): ProviderRefreshTarget | null => {
        const value = Option.getOrNull(registry.get(thread(threadId)).data);
        if (!value) return null;
        const snapshot = Option.getOrNull(registry.get(shellValue).snapshot);
        return {
          instanceId: value.modelSelection.instanceId,
          cwd:
            value.worktreePath ??
            snapshot?.projects.find((project) => project.id === value.projectId)?.workspaceRoot ??
            null,
        };
      };
      const provider = typeof target === "string" ? resolve(target) : target;
      if (!provider) return false;
      const { instanceId, cwd } = provider;
      return AsyncResult.isSuccess(
        await runCommand(registry, server.refreshProviders, {
          environmentId,
          input: {
            instanceId,
            // Workspace refreshes only populate skills and may reuse cached models.
            // Omit cwd for the model picker to force an instance-level probe.
            ...(!models && cwd ? { cwd } : {}),
            refreshModels: models,
          },
        }),
      );
    },
    thread,
    retry: async (registry) => {
      await runCommand(registry, catalog.retryNow, environmentId);
    },
    loadOlder: (registry, threadId) => {
      if (legacy) return legacy.loadOlder(registry, threadId);
      void runCommand(registry, loadHistory, { environmentId, input: threadId });
      return true;
    },
  };
}

function makeProviderSetup(
  server: ReturnType<typeof createServerEnvironmentAtoms>,
  environmentId: EnvironmentId,
): TuiProviderSetup {
  const settled = (result: AsyncResult.AsyncResult<unknown, unknown>) => {
    if (AsyncResult.isFailure(result)) throw Cause.squash(result.cause);
  };
  return {
    updateSettings: async (registry, patch, mutation) =>
      settled(
        await runCommand(registry, server.updateSettings, {
          environmentId,
          input: { patch, ...(mutation ? { providerInstanceMutation: mutation } : {}) },
        }),
      ),
    refresh: async (registry, instanceId) =>
      settled(
        await runCommand(registry, server.refreshProviders, {
          environmentId,
          input: { instanceId, refreshModels: true },
        }),
      ),
    authState: (instanceId) => server.providerAuthState({ environmentId, input: { instanceId } }),
    startAuth: async (registry, input) =>
      settled(await runCommand(registry, server.startProviderAuth, { environmentId, input })),
    respondAuth: async (registry, input) =>
      settled(await runCommand(registry, server.respondProviderAuth, { environmentId, input })),
    completeAuth: async (registry, input) =>
      settled(await runCommand(registry, server.completeProviderAuth, { environmentId, input })),
    cancelAuth: async (registry, input) =>
      settled(await runCommand(registry, server.cancelProviderAuth, { environmentId, input })),
    logout: async (registry, instanceId) =>
      settled(
        await runCommand(registry, server.logoutProviderAuth, {
          environmentId,
          input: { instanceId },
        }),
      ),
    installState: (instanceId) =>
      server.providerInstallState({ environmentId, input: { instanceId } }),
    startInstall: async (registry, instanceId) =>
      settled(
        await runCommand(registry, server.startProviderInstall, {
          environmentId,
          input: { instanceId },
        }),
      ),
    cancelInstall: async (registry, input) =>
      settled(await runCommand(registry, server.cancelProviderInstall, { environmentId, input })),
    update: async (registry, input) =>
      settled(await runCommand(registry, server.updateProvider, { environmentId, input })),
  };
}
