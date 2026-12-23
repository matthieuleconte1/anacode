import { RegistryContext, useAtomValue } from "@effect/atom-react";
import type { MessageId, ThreadId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useContext, useState } from "react";
import type { TuiClient } from "../connection/clientRuntime.ts";
import { checkpointRestoreTargets } from "../features/chat/checkpointRestore.ts";
import { ListFilterRow } from "../ui/FormField.tsx";
import { useKeyLayer } from "../ui/keymap.ts";
import { Stack, Text } from "../ui/primitives.tsx";
import { ListView } from "../ui/ListView.tsx";
import { EmptyState } from "../ui/StateMessage.tsx";
import { SelectionRow } from "../ui/SelectionRow.tsx";
import { inlineTerminalText, truncateEnd } from "../ui/textLayout.ts";
import { shortAge } from "./ResumePicker.tsx";
import { t } from "../ui/language.ts";

type RewindChoice = "conversation" | "files" | "cancel";

const CHOICE_LABELS: Readonly<Record<RewindChoice, string>> = {
  conversation: "Rewind the conversation",
  files: "Rewind the conversation and the files",
  cancel: "Never mind",
};

export function CheckpointRestore({
  client,
  threadId,
  active,
  width,
  height,
  initialMessageId,
  onClose,
  onForked,
}: {
  readonly client: TuiClient;
  readonly threadId: ThreadId;
  readonly active: boolean;
  readonly width: number;
  readonly height: number;
  /** Opens on the rewind confirmation for this prompt; Esc still leads back to the full list. */
  readonly initialMessageId?: MessageId;
  readonly onClose: (restored?: boolean) => void;
  readonly onForked: (threadId: ThreadId) => void;
}) {
  const registry = useContext(RegistryContext);
  const state = useAtomValue(client.thread(threadId));
  const interaction = useAtomValue(client.actions.state(threadId));
  const page = state.history;
  const thread = Option.getOrNull(state.data);
  const [filter, setFilter] = useState<string | null>(null);
  const needle = filter?.trim().toLocaleLowerCase();
  const targets = (thread ? checkpointRestoreTargets(thread).toReversed() : []).filter(
    (entry) => !needle || entry.message.text.toLocaleLowerCase().includes(needle),
  );
  const [cursor, setCursor] = useState(0);
  const [messageId, setMessageId] = useState<MessageId | null>(initialMessageId ?? null);
  const [choice, setChoice] = useState(0);
  const [forkFailed, setForkFailed] = useState(false);
  const selected = Math.min(cursor, Math.max(0, targets.length - 1));
  const pending = interaction.pending === "rewind";
  const target = targets.find((entry) => entry.message.id === messageId);
  // The server restores files only where no other thread can have changed them.
  const ownFiles = thread?.worktreePath != null;
  const choices: readonly RewindChoice[] = ownFiles
    ? ["conversation", "files", "cancel"]
    : ["conversation", "cancel"];
  const choose = async (chosen: RewindChoice | undefined) => {
    if (pending || !chosen) return;
    if (chosen === "cancel") {
      setMessageId(null);
      return;
    }
    if (!target) return;
    if (
      await client.actions.restoreCheckpoint(
        registry,
        threadId,
        target.message.id,
        chosen === "files",
      )
    )
      onClose(true);
  };
  const select = (id: MessageId) => {
    setMessageId(id);
    setChoice(0);
  };
  const move = (offset: number) => {
    if (messageId) setChoice((choice + offset + choices.length) % choices.length);
    else setCursor(Math.max(0, Math.min(targets.length - 1, selected + offset)));
  };
  useKeyLayer("restore", {
    active,
    modal: true,
    typing: filter !== null,
    bindings: {
      "restore.back": () => {
        if (pending) return;
        if (filter !== null) setFilter(null);
        else if (messageId) setMessageId(null);
        else onClose();
      },
      "restore.filter": {
        enabled: !pending && !messageId && filter === null,
        run: () => {
          setFilter("");
          setCursor(0);
        },
      },
      "restore.fork": {
        enabled:
          !pending &&
          !messageId &&
          filter === null &&
          Boolean(client.forkThreadFromRun && targets[selected]?.message.turnId),
        run: async () => {
          const runId = targets[selected]?.message.turnId;
          if (!runId || !thread) return;
          setForkFailed(false);
          const forked = await client.forkThreadFromRun?.(registry, {
            sourceThreadId: threadId,
            runId,
            title: `${thread.title} fork`,
          });
          if (forked) onForked(forked);
          else setForkFailed(true);
        },
      },
      "restore.up": {
        enabled: !pending,
        run: (key) => {
          if (filter !== null && key?.name !== "up") return false;
          move(-1);
        },
      },
      "restore.down": {
        enabled: !pending,
        run: (key) => {
          if (filter !== null && key?.name !== "down") return false;
          move(1);
        },
      },
      "restore.confirm": {
        enabled: !pending,
        run: () => {
          if (messageId) void choose(choices[choice]);
          else if (targets[selected]) select(targets[selected].message.id);
        },
      },
      "restore.loadOlder": {
        enabled:
          !pending &&
          !messageId &&
          filter === null &&
          Boolean(page?.hasMoreHistory) &&
          !page?.loading,
        run: () => {
          client.loadOlder(registry, threadId);
        },
      },
    },
  });
  const count = Math.max(1, height - 6);
  return (
    <Stack flexDirection="column" width="100%" height="100%">
      <ListFilterRow
        id="restore-filter"
        value={filter}
        focused={active}
        onInput={(value) => {
          setFilter(value);
          setCursor(0);
        }}
      >
        <Text height={1} flexShrink={0} tone={forkFailed ? "danger" : "muted"}>
          {messageId
            ? t("Go back to before this message? It returns to the message box.")
            : forkFailed
              ? t("The fork was not created. Try again.")
              : t("Go back to before one of your messages")}
        </Text>
      </ListFilterRow>
      <Stack height={1} flexShrink={0} />
      {messageId ? (
        <>
          <Text height={1} flexShrink={0}>
            {truncateEnd(
              inlineTerminalText(
                target?.message.text ?? t("The selected message is no longer available."),
              ),
              width,
            )}
          </Text>
          <Stack height={1} flexShrink={0} />
          <Text tone={ownFiles ? "warning" : "muted"}>
            {ownFiles
              ? t(
                  "Rewinding the files also discards anything changed in them since, your own edits included.",
                )
              : t(
                  "Files stay as they are. They can only go back in a thread with its own worktree.",
                )}
          </Text>
          <Stack height={1} flexShrink={0} />
          <ListView
            items={choices}
            selected={choice}
            height={choices.length}
            showCounter={false}
            itemKey={(item) => item}
            onActivate={(item) => {
              if (active && !pending) void choose(item);
            }}
            renderItem={(item, index) => (
              <SelectionRow
                selected={choice === index}
                active={active && !pending}
                label={t(CHOICE_LABELS[item])}
              />
            )}
          />
        </>
      ) : (
        <>
          <ListView
            items={targets}
            selected={selected}
            height={count}
            itemKey={(entry) => entry.message.id}
            empty={
              <EmptyState
                title={filter ? t("No prompts match.") : t("No checkpointed prompts available.")}
                description={
                  filter
                    ? t("Esc clears the filter.")
                    : t("Checkpoints appear after a turn finishes.")
                }
              />
            }
            onActivate={(entry) => {
              if (active) select(entry.message.id);
            }}
            renderItem={(entry, index) => (
              <SelectionRow
                selected={index === selected}
                active={active}
                label={truncateEnd(inlineTerminalText(entry.message.text), width - 6)}
                trailing={
                  <Text height={1} flexShrink={0} tone="muted">
                    {`${shortAge(entry.message.createdAt)} `}
                  </Text>
                }
              />
            )}
          />
          {page?.hasMoreHistory ? <Text tone="muted">{t("L Load older prompts")}</Text> : null}
        </>
      )}
      {pending ? (
        <Text tone="warning">{t("Rewinding chat… Waiting for the environment.")}</Text>
      ) : null}
      {interaction.error ? <Text tone="danger">{interaction.error}</Text> : null}
    </Stack>
  );
}
