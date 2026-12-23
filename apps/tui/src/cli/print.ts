import type { ThreadId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import type { AtomRegistry } from "effect/reactivity";

import type { TuiClient } from "../connection/clientRuntime.ts";
import type { TuiThread } from "../connection/models.ts";
import {
  attennaModel,
  DRAFT_THREAD_ID,
  makeDraftClient,
  newThreadDefaults,
} from "../features/chat/draftThread.ts";
import { approvalOptions, refusalOption, waitForAtom } from "../features/chat/interactions.ts";
import {
  applyLaunchChoices,
  namedThread,
  resumableThreads,
} from "../features/chat/launchChoices.ts";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { projectForFolder } from "../features/projects/projectForFolder.ts";
import { TuiPrintError, type TuiCliOptions } from "./options.ts";
import { t } from "../ui/language.ts";

const CONNECT_TIMEOUT_MS = 30_000;
const MAX_PIPED_CHARACTERS = 2_000_000;

/** Text piped into the command, so `cat log | anacode -p "why?"` works. */
export async function readPipedText(
  input: AsyncIterable<Uint8Array | string> & { readonly isTTY?: boolean },
): Promise<string> {
  if (input.isTTY) return "";
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of input) {
    text += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
    if (text.length > MAX_PIPED_CHARACTERS)
      throw new TuiPrintError(t("The piped text is too long to send as a message."));
  }
  return (text + decoder.decode()).trim();
}

/** The agent's last words in the turn, without the notes it wrote between tool calls. */
export function finalAnswer(thread: TuiThread): string {
  return (
    thread.messages
      .findLast((message) => message.role === "assistant" && message.text.trim() !== "")
      ?.text.trim() ?? ""
  );
}

/**
 * Sends one message and waits for the turn to end. Nobody can answer a permission request here, so
 * each is declined, and a question ends the turn.
 */
export async function runPrint({
  client,
  registry,
  cli,
  prompt,
  signal,
  stdout,
  stderr,
}: {
  readonly client: TuiClient;
  readonly registry: AtomRegistry.AtomRegistry;
  readonly cli: Pick<
    TuiCliOptions,
    "cwd" | "attenna" | "print" | "resume" | "model" | "permissionMode"
  >;
  readonly prompt: string;
  readonly signal: AbortSignal;
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}): Promise<number> {
  const startedAt = Date.now();
  const releases = [client.shell, client.providers, client.settings, client.connection].map(
    (atom) => registry.mount(atom as typeof client.shell),
  );
  try {
    const ready =
      (await waitForAtom(
        registry,
        client.shell,
        (value) => value.status === "live" && Option.isSome(value.snapshot),
        CONNECT_TIMEOUT_MS,
      )) &&
      (await waitForAtom(
        registry,
        client.providers,
        (value) => value.status === "live",
        CONNECT_TIMEOUT_MS,
      )) &&
      (await waitForAtom(registry, client.settings, (value) => value !== null, CONNECT_TIMEOUT_MS));
    if (!ready) throw new TuiPrintError(t("The T3 server did not answer in time."));
    const snapshot = Option.getOrThrow(registry.get(client.shell).snapshot);
    const scratchRoot = client.scratch ? registry.get(client.scratch.root) : null;
    const project = cli.attenna
      ? (snapshot.projects.find((item) => isScratchProject(item, scratchRoot)) ?? null)
      : projectForFolder(snapshot.projects, cli.cwd);
    const choices = {
      prompt,
      ...(cli.model ? { model: cli.model } : {}),
      ...(cli.permissionMode ? { permissionMode: cli.permissionMode } : {}),
    };
    let threadId: ThreadId;
    let previousTurn: string | null = null;
    if (cli.resume) {
      const found =
        cli.resume.type === "continue"
          ? resumableThreads(snapshot.threads).find((thread) => thread.projectId === project?.id)
          : namedThread(snapshot.threads, cli.resume.query);
      if (!found)
        throw new TuiPrintError(
          cli.resume.type === "continue"
            ? cli.attenna
              ? t("There is no conversation to continue.")
              : t("There is no conversation to continue in this folder.")
            : t("No conversation has that id or title."),
        );
      threadId = found.id;
      releases.push(registry.mount(client.thread(threadId) as never));
      const problem = await applyLaunchChoices(client, registry, threadId, choices);
      if (problem) throw new TuiPrintError(problem);
      const thread = Option.getOrThrow(registry.get(client.thread(threadId)).data);
      if (thread.latestTurn?.state === "running")
        throw new TuiPrintError(t("That conversation is still working on something."));
      previousTurn = thread.latestTurn?.turnId ?? null;
      if (!(await client.actions.send(registry, threadId)))
        throw new TuiPrintError(
          registry.get(client.actions.state(threadId)).error ?? t("The message was not sent."),
        );
    } else {
      if (!project && !cli.attenna && !client.runLocalCommand)
        throw new TuiPrintError(t("This folder is not a project on that T3 server."));
      const defaults = newThreadDefaults(
        registry.get(client.settings),
        registry.get(client.providers),
        project,
        client.session?.favoriteModels() ?? [],
      );
      const modelSelection =
        (cli.attenna ? attennaModel(client.session, registry.get(client.providers)) : null) ??
        defaults.modelSelection;
      if (!modelSelection)
        throw new TuiPrintError(t("No model is available. Set up a provider in T3 Code first."));
      const draft = makeDraftClient(client);
      draft.aim(registry, project, modelSelection, defaults.runtimeMode);
      const problem = await applyLaunchChoices(draft.client, registry, DRAFT_THREAD_ID, choices);
      if (problem) throw new TuiPrintError(problem);
      const started = await draft.start(registry, {
        project: project ?? (cli.attenna ? "scratch" : { folder: cli.cwd }),
        mode: "local",
        baseRef: "main",
      });
      if (typeof started === "string") throw new TuiPrintError(started);
      threadId = started.threadId;
      releases.push(registry.mount(client.thread(threadId) as never));
    }
    const thread = await waitForTurn({ client, registry, threadId, previousTurn, signal, stderr });
    const failed = thread.latestTurn?.state !== "completed";
    const answer = finalAnswer(thread);
    if (cli.print?.format === "json")
      stdout(
        `${JSON.stringify({
          type: "result",
          subtype: failed ? "error" : "success",
          is_error: failed,
          duration_ms: Date.now() - startedAt,
          result: answer,
          session_id: threadId,
          model: thread.modelSelection.model,
        })}\n`,
      );
    else if (answer) stdout(`${answer}\n`);
    if (failed)
      stderr(`${thread.session?.lastError ?? t("The agent stopped before finishing.")}\n`);
    return failed ? 1 : 0;
  } finally {
    for (const release of releases) release();
  }
}

function waitForTurn({
  client,
  registry,
  threadId,
  previousTurn,
  signal,
  stderr,
}: {
  readonly client: TuiClient;
  readonly registry: AtomRegistry.AtomRegistry;
  readonly threadId: ThreadId;
  readonly previousTurn: string | null;
  readonly signal: AbortSignal;
  readonly stderr: (text: string) => void;
}): Promise<TuiThread> {
  return new Promise((resolve, reject) => {
    const answered = new Set<string>();
    const cleanups: Array<() => void> = [];
    const settle = (finish: () => void) => {
      for (const cleanup of cleanups.splice(0)) cleanup();
      finish();
    };
    const check = () => {
      const thread = Option.getOrNull(registry.get(client.thread(threadId)).data);
      const interaction = registry.get(client.actions.state(threadId));
      if (!thread) return;
      const turn = thread.latestTurn;
      if (turn && turn.turnId !== previousTurn && turn.state !== "running") {
        settle(() => resolve(thread));
        return;
      }
      if (interaction.error && (!turn || turn.turnId === previousTurn)) {
        settle(() => reject(new TuiPrintError(interaction.error!)));
        return;
      }
      if (interaction.pending) return;
      const approval = thread.requests.approvals.find((item) => !answered.has(item.requestId));
      const refusal = approval ? refusalOption(approvalOptions(approval)) : undefined;
      if (approval && refusal) {
        answered.add(approval.requestId);
        stderr(`Declined: ${approval.detail ?? approval.requestKind}\n`);
        void client.actions.reply(registry, threadId, {
          kind: "approval",
          requestId: approval.requestId,
          decision: refusal.decision,
        });
        return;
      }
      const question = thread.requests.userInputs[0];
      if (question && !answered.has(question.requestId)) {
        answered.add(question.requestId);
        stderr(
          t("The agent asked a question, which --print cannot answer. Use anacode -c to reply.\n"),
        );
        void client.actions.interrupt(registry, threadId);
      }
    };
    const onAbort = () => {
      void client.actions
        .interrupt(registry, threadId)
        .finally(() => settle(() => reject(new TuiPrintError(t("Interrupted.")))));
    };
    cleanups.push(
      registry.subscribe(client.thread(threadId), check),
      registry.subscribe(client.actions.state(threadId), check),
      () => signal.removeEventListener("abort", onAbort),
    );
    signal.addEventListener("abort", onAbort, { once: true });
    check();
  });
}
