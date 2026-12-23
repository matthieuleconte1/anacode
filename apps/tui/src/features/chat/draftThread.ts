import { EMPTY_ENVIRONMENT_THREAD_STATE } from "@t3tools/client-runtime/state/threads";
import { deriveThreadTitleSeed } from "@t3tools/client-runtime/operations";
import {
  ModelSelection,
  ProjectId,
  ThreadId,
  type OrchestrationProjectShell,
  type RuntimeMode,
  type ServerSettings,
} from "@t3tools/contracts";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Atom, type AtomRegistry } from "effect/reactivity";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import type { TuiThread, TuiThreadState } from "../../connection/models.ts";
import type { TuiSessionState } from "../../persistence/sessionState.ts";
import { makeThreadInteractions, waitForAtom } from "./interactions.ts";
import {
  availableModelChoices,
  favoriteChoicesFirst,
  isFavoriteChoice,
  modelOptionsAreValid,
  type FavoriteModel,
  type ProviderCatalog,
} from "./providerChoices.ts";
import type { Face } from "../../ui/face.ts";
import { t } from "../../ui/language.ts";

/** The message box needs a thread to talk about, so home gives it one that only exists here. */
export const DRAFT_THREAD_ID = ThreadId.make("t3-tui-home-draft");
const NO_PROJECT = ProjectId.make("t3-tui-no-project");
/** Long enough for a slow server to publish the thread it just confirmed. */
const ARRIVAL_TIMEOUT_MS = 15_000;

const SavedModel = Schema.fromJsonString(ModelSelection);
const decodeModel = Schema.decodeUnknownOption(SavedModel);
const encodeModel = Schema.encodeSync(SavedModel);

/** Attenna goes on with the model last chosen in it, whichever conversation that was in. */
export function saveAttennaModel(session: TuiSessionState, selection: ModelSelection) {
  session.savePreference("attennaModel", encodeModel(selection));
}

/** Null when nothing was chosen yet, or when this server does not offer that model now. */
export function attennaModel(
  session: TuiClient["session"],
  catalog: ProviderCatalog,
): ModelSelection | null {
  const saved = Option.getOrNull(decodeModel(session?.preference("attennaModel")));
  if (!saved) return null;
  const provider = availableModelChoices(catalog.providers).find(
    (item) => item.provider.instanceId === saved.instanceId && item.model.slug === saved.model,
  )?.provider;
  if (!provider) return null;
  return modelOptionsAreValid(provider, saved)
    ? saved
    : { instanceId: saved.instanceId, model: saved.model };
}

/** What a new thread starts with: a favorite, then the project's default, then the provider's. */
export function newThreadDefaults(
  settings: ServerSettings | null,
  catalog: ProviderCatalog,
  project: OrchestrationProjectShell | null,
  favorites: readonly FavoriteModel[],
): {
  readonly modelSelection: ModelSelection | null;
  readonly runtimeMode: RuntimeMode;
  readonly mode: "local" | "worktree";
} {
  const defaults =
    settings === null
      ? null
      : project
        ? resolveProjectSettings(settings, project.id, project).settings
        : settings;
  const preferred = defaults?.defaultModelSelection;
  const choices = availableModelChoices(catalog.providers);
  const ranked = favoriteChoicesFirst(choices, favorites);
  const choice =
    ranked.find((item) => isFavoriteChoice(favorites, item)) ??
    choices.find(
      (item) =>
        item.provider.instanceId === preferred?.instanceId && item.model.slug === preferred.model,
    ) ??
    choices.find((item) => item.model.isDefault) ??
    choices[0];
  return {
    modelSelection: !choice
      ? null
      : preferred?.instanceId === choice.provider.instanceId &&
          preferred.model === choice.model.slug
        ? preferred
        : { instanceId: choice.provider.instanceId, model: choice.model.slug },
    runtimeMode: defaults?.defaultRuntimeMode ?? "full-access",
    mode: defaults?.defaultThreadEnvMode ?? "local",
  };
}

function draftThread(
  project: OrchestrationProjectShell | null,
  modelSelection: ModelSelection,
  runtimeMode: RuntimeMode,
): TuiThread {
  const now = DateTime.formatIso(DateTime.nowUnsafe());
  return {
    id: DRAFT_THREAD_ID,
    projectId: project?.id ?? NO_PROJECT,
    title: "New thread",
    modelSelection,
    runtimeMode,
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    pullRequests: [],
    latestTurn: null,
    session: null,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    deletedAt: null,
    settledOverride: null,
    settledAt: null,
    messages: [],
    activities: [],
    checkpoints: [],
    requests: { approvals: [], userInputs: [] },
    agents: [],
  };
}

/**
 * A client whose one thread is the message being written on home. The composer works on it as on
 * any thread; nothing reaches the server until `start` creates the real one.
 */
export function makeDraftClient(client: TuiClient) {
  const state = Atom.make<TuiThreadState>({
    ...EMPTY_ENVIRONMENT_THREAD_STATE,
    error: Option.none(),
    data: Option.none(),
  }).pipe(Atom.keepAlive);
  const update = (registry: AtomRegistry.AtomRegistry, patch: Partial<TuiThread>) =>
    registry.update(state, (value) => ({
      ...value,
      data: Option.map(value.data, (thread) => ({ ...thread, ...patch })),
    }));
  const interactions = makeThreadInteractions({
    thread: () => state,
    connection: client.connection,
    providers: client.providers,
    shell: client.shell,
    dispatch: async () => false,
  });
  const { session: _session, ...shared } = client;
  let side: Face = "anacode";
  const picked: { [Side in Face]?: ModelSelection } = {};
  const draft: TuiClient = {
    ...shared,
    thread: () => state,
    actions: {
      ...interactions,
      changeModel: async (registry, _threadId, modelSelection) => {
        picked[side] = modelSelection;
        update(registry, { modelSelection });
        return true;
      },
    },
    refreshProvider: (registry, _target, models) => {
      const thread = Option.getOrNull(registry.get(state).data);
      if (!thread) return Promise.resolve(false);
      const cwd =
        Option.getOrNull(registry.get(client.shell).snapshot)?.projects.find(
          (project) => project.id === thread.projectId,
        )?.workspaceRoot ?? null;
      return client.refreshProvider(
        registry,
        { instanceId: thread.modelSelection.instanceId, cwd },
        models,
      );
    },
  };
  return {
    client: draft,
    state,
    /** Points the draft at a project, keeping a model that was already chosen by hand. */
    aim: (
      registry: AtomRegistry.AtomRegistry,
      project: OrchestrationProjectShell | null,
      modelSelection: ModelSelection,
      runtimeMode: RuntimeMode,
      face: Face = "anacode",
    ) => {
      side = face;
      registry.set(state, {
        ...EMPTY_ENVIRONMENT_THREAD_STATE,
        error: Option.none(),
        status: "live",
        data: Option.some(draftThread(project, picked[side] ?? modelSelection, runtimeMode)),
      });
    },
    /** Drops a model chosen by hand on this side. */
    forgetModel: (face: Face) => {
      delete picked[face];
    },
    /**
     * Creates the thread and sends the draft as its first message. The draft moves into the new
     * thread first, so a send that fails leaves the text in that thread's own message box.
     */
    start: async (
      registry: AtomRegistry.AtomRegistry,
      target: {
        /** A folder is added as a project first. "scratch" is for a conversation without one. */
        readonly project: OrchestrationProjectShell | { readonly folder: string } | "scratch";
        readonly mode: "local" | "worktree";
        readonly baseRef: string;
      },
    ): Promise<{ readonly threadId: ThreadId; readonly projectId: ProjectId } | string> => {
      const written = registry.get(interactions.state(DRAFT_THREAD_ID));
      const thread = Option.getOrNull(registry.get(state).data);
      if (!thread) return t("Still loading. Try again in a moment.");
      let projectId: ProjectId;
      if (target.project === "scratch" || "folder" in target.project) {
        const created =
          target.project === "scratch"
            ? await client.scratch?.ensure(registry)
            : await client.newProjects.createLocal(registry, target.project.folder);
        if (!created)
          return target.project === "scratch"
            ? t("This version of T3 Code cannot start a conversation without a project.")
            : (registry.get(client.newProjects.state).error ?? t("The folder was not added."));
        client.newProjects.reset(registry);
        const listed = await waitForAtom(
          registry,
          client.shell,
          (value) =>
            Option.exists(value.snapshot, (snapshot) =>
              snapshot.projects.some((project) => project.id === created),
            ),
          ARRIVAL_TIMEOUT_MS,
        );
        if (!listed) return t("The folder was added, but it has not appeared yet. Try again.");
        projectId = created;
      } else projectId = target.project.id;
      const titleSeed = deriveThreadTitleSeed({
        text: written.draft,
        attachments: written.attachments,
      });
      const threadId = await client.newThreads.create(registry, {
        projectId,
        title: titleSeed,
        modelSelection: thread.modelSelection,
        runtimeMode: written.runtimeMode ?? thread.runtimeMode,
        mode: target.mode,
        baseRef: target.baseRef,
      });
      if (!threadId) {
        const problem = registry.get(client.newThreads.state).error;
        // Nothing was made that a retry could reuse, so the next try starts over.
        if (!registry.get(client.newThreads.state).attempt?.worktree)
          client.newThreads.abandon(registry);
        return problem ?? t("The thread was not created.");
      }
      client.newThreads.reset(registry);
      const arrived =
        (await waitForAtom(
          registry,
          client.shell,
          (value) =>
            Option.exists(value.snapshot, (snapshot) =>
              snapshot.threads.some((item) => item.id === threadId),
            ),
          ARRIVAL_TIMEOUT_MS,
        )) &&
        (await waitForAtom(
          registry,
          client.thread(threadId),
          (value) => value.status === "live" && Option.isSome(value.data),
          ARRIVAL_TIMEOUT_MS,
        ));
      client.actions.adoptDraft(registry, threadId, written);
      interactions.adoptDraft(registry, DRAFT_THREAD_ID, {
        draft: "",
        pastes: [],
        attachments: [],
        skill: null,
        runtimeMode: null,
        interactionMode: null,
      });
      if (!arrived) return t("The thread was created, but it has not appeared yet. See /resume.");
      // The thread shows its own progress and errors from here, so nothing waits for the reply.
      void client.actions.send(registry, threadId, titleSeed);
      return { threadId, projectId };
    },
  };
}

export type DraftClient = ReturnType<typeof makeDraftClient>;
