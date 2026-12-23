import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { formatProviderSkillDisplayName } from "@t3tools/shared/inlineSkills";
import type { ModelSelection, ServerProvider, ThreadId } from "@t3tools/contracts";
import {
  getProviderOptionCurrentLabel,
  type getProviderOptionDescriptors,
} from "@t3tools/shared/model";
import { useContext, type RefObject } from "react";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import type { TuiThread } from "../../connection/models.ts";
import { permissionChoices, planModeProblem } from "../../features/chat/composerModes.ts";
import type { ThreadInteractionState } from "../../features/chat/interactions.ts";
import {
  selectableSkills,
  selectionForModel,
  type ModelChoice,
} from "../../features/chat/providerChoices.ts";
import {
  completeSkillDraft,
  skillCompletionAt,
  type SkillCompletion,
} from "../../features/chat/skillCompletion.ts";
import { useUi } from "../../ui/context.tsx";
import type { ThemeToken } from "../../ui/theme.ts";
import { commandMatch, composerCommands } from "../../features/chat/composerCommands.ts";
import type { AppCommandCall } from "../../features/chat/appCommands.ts";
import { sideChatProblem } from "../../features/chat/sideChat.ts";
import {
  completePathDraft,
  pathCompletionAt,
  type PathCompletion,
} from "../../features/chat/pathCompletion.ts";
import { useProjectPathSearch } from "./useProjectPathSearch.ts";
import type { PromptEditorControl } from "../PromptEditor.tsx";
import type { ComposerMenuRow } from "./ComposerMenu.tsx";
import { t } from "../../ui/language.ts";

/** A setting shown under the message. Pressing it opens its choices. */
interface ComposerControl {
  readonly id: string;
  readonly label: string;
  readonly tone: ThemeToken;
}

const isEffort = (option: { readonly id: string; readonly label: string }) =>
  /effort|reasoning|thinking/iu.test(`${option.id} ${option.label}`);

/** What the composer's controls say and what choosing a menu row does. */
export function useComposerChoices({
  client,
  threadId,
  thread,
  provider,
  everyModel,
  model,
  descriptors,
  interaction,
  catalogStatus,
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
  openMenu,
  onCommand,
}: {
  readonly client: TuiClient;
  readonly threadId: ThreadId;
  readonly thread: TuiThread | null;
  readonly provider: ServerProvider | undefined;
  /** Models of every provider, while the thread can still start with any of them. */
  readonly everyModel?: readonly ModelChoice[] | undefined;
  readonly model: ServerProvider["models"][number] | undefined;
  readonly descriptors: ReturnType<typeof getProviderOptionDescriptors>;
  readonly interaction: ThreadInteractionState;
  readonly catalogStatus: string;
  readonly menu: string | null;
  readonly query: string;
  readonly cursor: number;
  readonly cwd: string | null;
  readonly completion: SkillCompletion | null;
  readonly pathTrigger: PathCompletion | null;
  readonly editor: RefObject<PromptEditorControl | null>;
  readonly menuGeneration: RefObject<number>;
  readonly mounted: RefObject<boolean>;
  readonly where: "thread" | "home";
  /** Newest first. */
  readonly earlierPrompts: readonly { readonly id: string; readonly prompt: string }[];
  readonly close: () => void;
  readonly openMenu: (id: string) => void;
  readonly onCommand: (command: AppCommandCall) => void;
}) {
  const registry = useContext(RegistryContext);
  const { face } = useUi();
  const planProblem = planModeProblem(provider);
  const runtimeMode = interaction.runtimeMode ?? thread?.runtimeMode;
  const interactionMode =
    interaction.interactionMode ?? (planProblem ? "default" : thread?.interactionMode);
  const plan = interactionMode === "plan";
  const control = (item: (typeof descriptors)[number]): ComposerControl => {
    const value = getProviderOptionCurrentLabel(item) ?? t("Default");
    // How hard the model thinks is what people read here, so it needs no label.
    const effort = isEffort(item);
    return {
      id: `option:${item.id}`,
      label: effort && item.type !== "boolean" ? value : `${item.label}: ${value}`,
      tone: effort ? "warning" : "muted",
    };
  };
  const buttons: readonly ComposerControl[] = [
    { id: "mode", label: plan ? t("Plan") : t("Build"), tone: plan ? "highlight" : "secondary" },
    {
      id: "models",
      label: model?.shortName ?? model?.name ?? thread?.modelSelection.model ?? t("Loading"),
      tone: "text",
    },
    ...descriptors.filter(isEffort).map(control),
    {
      id: "permissions",
      label: t(
        permissionChoices.find((choice) => choice.id === runtimeMode)?.label ?? "Permissions",
      ),
      tone: runtimeMode === "full-access" ? "danger" : "muted",
    },
    ...descriptors.filter((item) => !isEffort(item)).map(control),
  ];
  const needle = (menu === "skills" ? (completion?.query ?? "") : query).toLocaleLowerCase();
  const threadCapabilities = useAtomValue(client.threadCapabilities);
  const ranked = <Item extends { readonly name: string; readonly detail: string }>(
    items: readonly Item[],
  ) =>
    items
      .flatMap((item) => {
        const rank = commandMatch(item, needle);
        return rank === null ? [] : [{ item, rank }];
      })
      .toSorted((left, right) => left.rank - right.rank)
      .map(({ item }) => item);
  const everyCommand = composerCommands(provider, {
    where,
    face,
    sideChats: where === "thread" && sideChatProblem(thread, threadCapabilities) === null,
  });
  const commands = ranked(everyCommand);
  /** False only when the lists are in and nothing answers to the name. */
  const isKnownCommand = (name: string) =>
    !provider ||
    catalogStatus !== "live" ||
    everyCommand.some((command) => command.name === name) ||
    selectableSkills(provider, cwd).some((skill) => skill.name === name);
  const files = useProjectPathSearch({
    client,
    cwd,
    query: menu === "files" ? (pathTrigger?.query ?? null) : null,
  });
  const skills = provider
    ? selectableSkills(provider, cwd).filter((skill) =>
        `${skill.name} ${skill.displayName ?? ""} ${skill.description ?? ""}`
          .toLocaleLowerCase()
          .includes(needle),
      )
    : [];
  const providerName = (item: ServerProvider) => item.displayName ?? item.instanceId;
  const models: readonly ModelChoice[] = (
    everyModel ?? (provider ? provider.models.map((item) => ({ provider, model: item })) : [])
  ).filter((choice) =>
    `${everyModel ? providerName(choice.provider) : ""} ${choice.model.name} ${choice.model.slug}`
      .toLocaleLowerCase()
      .includes(needle),
  );
  const descriptor = descriptors.find((item) => `option:${item.id}` === menu);
  const choices = descriptor
    ? [
        { label: t("Provider default"), value: undefined as string | boolean | undefined },
        ...(descriptor.type === "boolean"
          ? [
              { label: t("On"), value: true },
              { label: t("Off"), value: false },
            ]
          : descriptor.options.map((item) => ({ label: item.label, value: item.id }))),
      ].filter((item) => item.label.toLocaleLowerCase().includes(needle))
    : [];
  const modeChoices = (
    menu === "permissions"
      ? permissionChoices.map((choice) => ({
          ...choice,
          label: t(choice.label),
          detail: t(choice.detail),
        }))
      : [
          { id: "default", label: t("Build"), detail: t("Work on the task normally.") },
          {
            id: "plan",
            label: `Plan${planProblem ? t(" (unavailable)") : ""}`,
            detail: planProblem ?? t("Plan the work before making changes."),
          },
        ]
  ).filter((item) => item.label.toLocaleLowerCase().includes(needle));
  const prompts =
    menu === "history"
      ? earlierPrompts.filter((entry) => entry.prompt.toLocaleLowerCase().includes(needle))
      : [];
  const rows: readonly ComposerMenuRow[] =
    menu === "permissions" || menu === "mode"
      ? modeChoices.map((item) => ({
          ...item,
          current: item.id === (menu === "permissions" ? runtimeMode : interactionMode),
        }))
      : menu === "history"
        ? prompts.map((entry) => ({ id: entry.id, label: entry.prompt, detail: "" }))
        : menu === "files"
          ? files.entries.map((entry) => ({
              id: entry.path,
              label: `@${entry.path}${entry.kind === "directory" ? "/" : ""}`,
              detail: "",
            }))
          : menu === "skills"
            ? [
                ...commands.map((command) => ({
                  id: `command:${command.name}`,
                  label: `/${command.name}`,
                  detail: command.detail,
                })),
                ...skills.map((skill) => ({
                  id: skill.path,
                  label: `/${skill.name}`,
                  detail:
                    skill.shortDescription ??
                    skill.description ??
                    formatProviderSkillDisplayName(skill),
                })),
              ]
            : menu === "models"
              ? models.map((choice) => ({
                  id: JSON.stringify([choice.provider.instanceId, choice.model.slug]),
                  label: choice.model.name,
                  detail: everyModel ? providerName(choice.provider) : choice.model.slug,
                  current:
                    choice.provider.instanceId === thread?.modelSelection.instanceId &&
                    choice.model.slug === thread.modelSelection.model,
                }))
              : choices.map((item, rowIndex) => ({
                  id: String(rowIndex),
                  label: item.label,
                  detail: "",
                  current:
                    descriptor !== undefined &&
                    item.value !== undefined &&
                    item.label === getProviderOptionCurrentLabel(descriptor),
                }));
  const index = Math.max(0, Math.min(cursor, rows.length - 1));
  const busy =
    interaction.pending !== null || interaction.modelPending !== null || catalogStatus !== "live";
  const choose = (selected: number) => {
    if (menu === "files") {
      const entry = files.entries[selected];
      const live = editor.current?.snapshot();
      const trigger = live ? pathCompletionAt(live.text, live.cursor) : null;
      if (!entry || !live || !trigger) return;
      const replacement = completePathDraft(live.text, trigger, entry.path);
      close();
      editor.current?.replace(replacement.text, replacement.cursor);
      return;
    }
    if (menu === "history") {
      const entry = prompts[selected];
      close();
      if (entry) editor.current?.replace(entry.prompt, entry.prompt.length);
      return;
    }
    const command = menu === "skills" ? commands[selected] : undefined;
    if (command?.kind === "app") {
      const live = editor.current?.snapshot();
      const trigger = live ? skillCompletionAt(live.text, live.cursor) : null;
      if (!live || !trigger) return;
      const remaining = completeSkillDraft(live.text, "", trigger);
      close();
      editor.current?.replace(remaining.text, remaining.cursor);
      onCommand({ name: command.command, argument: "" });
      return;
    }
    if (command) {
      const live = editor.current?.snapshot();
      const trigger = live ? skillCompletionAt(live.text, live.cursor) : null;
      if (!live || !trigger) return;
      if ((command.kind === "mode" || command.kind === "run") && (busy || !thread || !provider))
        return;
      if (command.kind === "text") {
        const replacement = `${live.text.slice(0, trigger.start)}/${command.name} ${live.text.slice(trigger.end).replace(/^ /u, "")}`;
        close();
        editor.current?.replace(replacement, trigger.start + command.name.length + 2);
        return;
      }
      const remaining = completeSkillDraft(live.text, "", trigger);
      close();
      editor.current?.replace(remaining.text, remaining.cursor);
      if (command.kind === "model") openMenu("models");
      else if (command.kind === "mode")
        client.actions.setInteractionMode(registry, threadId, command.mode);
      else void client.actions.sendCommand(registry, threadId, `/${command.name}`);
      return;
    }
    if (busy || !thread || !provider || !rows[selected]) return;
    if (menu === "skills") {
      const live = editor.current?.snapshot();
      const trigger = live ? skillCompletionAt(live.text, live.cursor) : null;
      if (!trigger || trigger.query !== completion?.query || trigger.text !== interaction.draft)
        return;
      const previousPrefix = interaction.skill?.prefix;
      if (
        !client.actions.selectSkill(
          registry,
          threadId,
          skills[selected - commands.length]!,
          trigger,
        )
      )
        return;
      const current = registry.get(client.actions.state(threadId));
      const replacement = completeSkillDraft(
        trigger.text,
        current.skill!.prefix,
        trigger,
        previousPrefix,
      );
      close();
      editor.current?.replace(replacement.text, replacement.cursor);
      return;
    }
    if (menu === "permissions") {
      const choice = permissionChoices.find((item) => item.id === rows[selected]!.id);
      if (choice && client.actions.setRuntimeMode(registry, threadId, choice.id)) close();
      return;
    }
    if (menu === "mode") {
      const mode = rows[selected]!.id;
      if (
        (mode === "default" || mode === "plan") &&
        client.actions.setInteractionMode(registry, threadId, mode)
      )
        close();
      return;
    }
    let selection: ModelSelection;
    if (menu === "models")
      selection = selectionForModel(
        models[selected]!.provider,
        models[selected]!.model.slug,
        thread.modelSelection,
      );
    else if (descriptor) {
      const options = (thread.modelSelection.options ?? []).filter(
        (option) => option.id !== descriptor.id,
      );
      const value = choices[selected]!.value;
      if (value !== undefined) options.push({ id: descriptor.id, value });
      selection = {
        instanceId: provider.instanceId,
        model: thread.modelSelection.model,
        ...(options.length ? { options } : {}),
      };
    } else return;
    const generation = menuGeneration.current;
    void client.actions.changeModel(registry, threadId, selection).then((ok) => {
      if (ok && face === "attenna") client.rememberAttennaModel?.(selection);
      if (mounted.current && ok && generation === menuGeneration.current) close();
    });
  };
  const title =
    menu === "history"
      ? t("Earlier prompts")
      : menu === "files"
        ? t("Files")
        : menu === "skills"
          ? t("Commands and skills")
          : menu === "models"
            ? t("Models")
            : menu === "permissions"
              ? t("Permissions")
              : menu === "mode"
                ? t("Mode")
                : (descriptor?.label ?? t("Options"));
  const effortControl = descriptors.find(isEffort);
  return {
    effortMenu: effortControl ? `option:${effortControl.id}` : null,
    runtimeMode,
    planSupported: planProblem === null,
    buttons,
    rows,
    index,
    choose,
    isKnownCommand,
    title,
    plan,
    filesEmpty: files.status,
  };
}
