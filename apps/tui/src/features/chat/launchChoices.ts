import type { RuntimeMode, ThreadId } from "@t3tools/contracts";
import type { AtomRegistry } from "effect/reactivity";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import type { TuiThreadShell } from "../../connection/models.ts";
import * as Option from "effect/Option";
import { waitForAtom } from "./interactions.ts";
import { availableModelChoices, findModelChoice, selectionForModel } from "./providerChoices.ts";
import { t } from "../../ui/language.ts";

const LOAD_TIMEOUT_MS = 15_000;

/** What the command line chose for the conversation it opens. */
export interface LaunchChoices {
  readonly prompt?: string;
  readonly model?: string;
  readonly permissionMode?: RuntimeMode | "plan";
}

/** Conversations a person can go back to, newest first. Subagents and side chats open from theirs. */
export function resumableThreads(threads: readonly TuiThreadShell[]) {
  return threads
    .filter(
      (thread) =>
        !thread.archivedAt &&
        thread.lineage?.relationshipToParent !== "subagent" &&
        thread.lineage?.sideChat !== true,
    )
    .toSorted((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

/** The conversation `--resume` names, by id or by its whole title. */
export function namedThread(threads: readonly TuiThreadShell[], query: string) {
  const wanted = query.trim().toLocaleLowerCase();
  if (!wanted) return undefined;
  return resumableThreads(threads).find(
    (thread) =>
      thread.id.toLocaleLowerCase() === wanted || thread.title.toLocaleLowerCase() === wanted,
  );
}

/** Applies the choices and writes the message. Returns what went wrong, or null. */
export async function applyLaunchChoices(
  client: TuiClient,
  registry: AtomRegistry.AtomRegistry,
  threadId: ThreadId,
  choices: LaunchChoices,
): Promise<string | null> {
  const loaded = await waitForAtom(
    registry,
    client.thread(threadId),
    (value) => value.status === "live" && Option.isSome(value.data),
    LOAD_TIMEOUT_MS,
  );
  const thread = Option.getOrNull(registry.get(client.thread(threadId)).data);
  if (choices.prompt) client.actions.setDraft(registry, threadId, choices.prompt);
  if (!loaded || !thread) return t("The conversation is still loading. Send the message again.");
  if (choices.model) {
    const choice = findModelChoice(
      availableModelChoices(registry.get(client.providers).providers),
      choices.model,
      thread.modelSelection.instanceId,
    );
    if (!choice) return t`No available model matches "${choices.model}".`;
    const changed = await client.actions.changeModel(
      registry,
      threadId,
      selectionForModel(choice.provider, choice.model.slug, thread.modelSelection),
    );
    if (!changed)
      return registry.get(client.actions.state(threadId)).error ?? t("The model was not changed.");
  }
  if (choices.permissionMode === "plan")
    client.actions.setInteractionMode(registry, threadId, "plan");
  else if (choices.permissionMode)
    client.actions.setRuntimeMode(registry, threadId, choices.permissionMode);
  return null;
}
