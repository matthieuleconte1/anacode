import type { MouseEvent } from "@opentui/core";
import { visibleThreadPullRequests } from "@t3tools/shared/threadPullRequests";
import { useState, type ReactNode } from "react";
import type { TuiThread } from "../../connection/models.ts";
import { formatTokens } from "../../features/chat/contextUsage.ts";
import type { ConnectionStatus } from "../../features/chat/connectionStatus.ts";
import {
  sessionFiles,
  sessionTodos,
  type SessionTodo,
} from "../../features/chat/sessionSummary.ts";
import { useThemeColor, useUi } from "../../ui/context.tsx";
import { displayPath, truncateStart } from "../../ui/displayPath.ts";
import { FadeInText } from "../../ui/motion.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { inlineTerminalText, truncateEnd } from "../../ui/textLayout.ts";
import { barBorderCharacters } from "../../ui/Panel.tsx";
import { projectColor } from "../../ui/projectColor.ts";
import { TextButton } from "../../ui/TextButton.tsx";
import { Meter } from "../../ui/Meter.tsx";
import type { OrchestrationProjectShell, ServerProvider } from "@t3tools/contracts";
import type { TuiWorkspace } from "../../connection/clientRuntime.ts";
import type { DiffStart } from "../../features/chat/workspaceActions.ts";
import { LimitBars } from "./LimitBars.tsx";
import type { WorkspaceMenu } from "./useWorkspaceMenu.tsx";
import { WorkspaceSection } from "./WorkspaceSection.tsx";
import { t } from "../../ui/language.ts";

export const SESSION_PANEL_WIDTH = 43;
const INNER_WIDTH = SESSION_PANEL_WIDTH - 5;
/** Transcript rows below which the card would be all edge and no content. */
export const CARD_MINIMUM = 8;
const METER_WIDTH = INNER_WIDTH - 11;
/** Longer lists can be folded, and a folded list stays folded while the thread is open. */
const FOLDABLE = 3;

function Section({
  title,
  count,
  children,
}: {
  readonly title: string;
  readonly count: number;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const { capabilities } = useUi();
  const foldable = count >= FOLDABLE;
  const arrow = capabilities.unicode ? (open ? "▼ " : "▶ ") : open ? "v " : "> ";
  return (
    <Stack flexDirection="column" flexShrink={0}>
      <Text
        height={1}
        strong
        tone="accent"
        wrapMode="none"
        onMouseDown={() => {
          if (foldable) setOpen((current) => !current);
        }}
      >
        {`${foldable ? arrow : ""}${title}`}
      </Text>
      {open || !foldable ? children : null}
    </Stack>
  );
}

const TODO_MARKS: Readonly<Record<SessionTodo["status"], string>> = {
  completed: "✓",
  running: "•",
  pending: " ",
};

/** The link to the T3 Code server. While it is down, a click tries again. */
function ConnectionRow({
  status,
  machine,
  onReconnect,
}: {
  readonly status: ConnectionStatus;
  readonly machine: string;
  readonly onReconnect: () => void;
}) {
  const { capabilities } = useUi();
  const connected = status === "Connected";
  const failed = status === "Offline" || status === "Access blocked" || status === "Sync failed";
  const tone = connected ? "success" : failed ? "danger" : "warning";
  const room = INNER_WIDTH - `* T3 Code ${t(status)}  `.length;
  return (
    <Stack
      id="session-connection"
      flexDirection="row"
      height={1}
      flexShrink={0}
      onMouseDown={(event: MouseEvent) => {
        if (event.button !== 0 || connected) return;
        event.preventDefault();
        event.stopPropagation();
        onReconnect();
      }}
    >
      <Text tone={tone} height={1} flexShrink={0} selectable={false}>
        {capabilities.unicode ? "● " : "* "}
      </Text>
      <Text strong height={1} flexShrink={0} selectable={false}>
        T3 Code
      </Text>
      <Text tone={tone} height={1} flexGrow={1} flexShrink={0} selectable={false}>
        {` ${t(status)}`}
      </Text>
      <Text tone="muted" height={1} flexShrink={0} wrapMode="none" selectable={false}>
        {truncateEnd(inlineTerminalText(machine), room, capabilities.unicode)}
      </Text>
    </Stack>
  );
}

/**
 * What this thread is about at a glance: a card over the corner that is only as tall as it needs,
 * or the whole side of the screen with the modified files as well.
 */
export function SessionPanel({
  thread,
  height,
  cwd,
  branch,
  shape,
  project,
  connection,
  machine,
  workspace,
  limits,
  menu,
  onOpenUsage,
  onOpenGit,
  onOpenBranches,
  onOpenDiff,
  onOpenPullRequests,
  onExpand,
  onReconnect,
}: {
  readonly thread: TuiThread | null;
  /** The most a card may take, and exactly what the other shapes take. */
  readonly height: number;
  readonly cwd: string | null;
  readonly branch: string | null;
  /** `over` covers the transcript because the terminal is too narrow for both. */
  readonly shape: "card" | "docked" | "over";
  readonly project: OrchestrationProjectShell | undefined;
  readonly connection: ConnectionStatus;
  readonly onExpand: () => void;
  readonly onReconnect: () => void;
  readonly machine: string;
  readonly workspace: TuiWorkspace | undefined;
  /** The account this thread runs on. */
  readonly limits: ServerProvider | undefined;
  readonly menu: WorkspaceMenu;
  readonly onOpenUsage: () => void;
  readonly onOpenGit: () => void;
  readonly onOpenBranches: () => void;
  readonly onOpenDiff: (start?: DiffStart) => void;
  readonly onOpenPullRequests: () => void;
}) {
  const { theme, capabilities } = useUi();
  const card = shape === "card";
  const edge = project && capabilities.color ? projectColor(project, theme) : undefined;
  const background = useThemeColor("panel");
  const files = thread ? sessionFiles(thread, cwd) : [];
  const todos = thread ? sessionTodos(thread) : [];
  const usage = thread?.contextUsage;
  const pullRequests = visibleThreadPullRequests(thread?.pullRequests ?? []);
  const folder = cwd ? displayPath(cwd) : "";
  return (
    <Stack
      id="session-panel"
      width={SESSION_PANEL_WIDTH}
      {...(card ? { maxHeight: height } : { height })}
      flexShrink={0}
      flexDirection="column"
      paddingX={2}
      paddingTop={1}
      paddingBottom={1}
      overflow="hidden"
      border={["left"]}
      {...(capabilities.unicode ? { customBorderChars: barBorderCharacters } : {})}
      {...(edge ? { borderColor: edge } : {})}
      {...(card ? { position: "absolute" as const, right: 0, top: 1 } : {})}
      {...(shape === "over" ? { position: "absolute" as const, right: 0, top: 0, zIndex: 40 } : {})}
      {...(background ? { backgroundColor: background } : {})}
    >
      <scrollbox
        flexGrow={card ? 0 : 1}
        flexShrink={1}
        width="100%"
        scrollX={false}
        verticalScrollbarOptions={{ visible: false }}
      >
        <Stack flexDirection="column" gap={1} flexShrink={0}>
          <Stack flexDirection="row" flexShrink={0} gap={2}>
            <Stack flexGrow={1} flexShrink={1} minWidth={0}>
              <FadeInText key={thread?.title ?? ""} strong wrapMode="word" surface="panel">
                {inlineTerminalText(thread?.title ?? "")}
              </FadeInText>
            </Stack>
            <TextButton
              id="session-panel-expand"
              label={card ? t("Expand") : t("Shrink")}
              onPress={onExpand}
            />
          </Stack>
          <WorkspaceSection
            workspace={workspace}
            cwd={cwd}
            branch={branch}
            separate={Boolean(thread?.worktreePath)}
            menu={menu}
            width={INNER_WIDTH}
            onOpenBranches={onOpenBranches}
            onOpenDiff={onOpenDiff}
            onOpenGit={onOpenGit}
          />
          <Section title={t("Context")} count={0}>
            {usage ? (
              <>
                <Text tone="muted" height={1}>{t`${formatTokens(usage.usedTokens)} tokens`}</Text>
                {usage.percent === null ? null : (
                  <Text tone="muted" height={1} wrapMode="none">
                    <Meter
                      share={usage.percent / 100}
                      width={METER_WIDTH}
                      color={usage.percent >= 90 ? theme.danger : theme.accent}
                    />
                    {t`${usage.percent}% used`.padStart(INNER_WIDTH - METER_WIDTH)}
                  </Text>
                )}
              </>
            ) : (
              <Text tone="muted" height={1}>
                {t("Nothing used yet")}
              </Text>
            )}
          </Section>
          <LimitBars provider={limits} onPress={onOpenUsage} />
          {todos.some((todo) => todo.status !== "completed") ? (
            <Section title={t("Todo")} count={todos.length}>
              {todos.map((todo, index) => (
                <Stack key={index} flexDirection="row" flexShrink={0}>
                  <Text
                    height={1}
                    flexShrink={0}
                    tone={todo.status === "running" ? "warning" : "muted"}
                  >{`[${TODO_MARKS[todo.status]}] `}</Text>
                  <Text
                    flexGrow={1}
                    flexShrink={1}
                    minWidth={0}
                    wrapMode="word"
                    tone={todo.status === "running" ? "warning" : "muted"}
                  >
                    {inlineTerminalText(todo.text)}
                  </Text>
                </Stack>
              ))}
            </Section>
          ) : null}
          {!card && files.length > 0 ? (
            <Section title={t("Modified Files")} count={files.length}>
              {files.map((file) => {
                const added = file.additions ? `+${file.additions}` : "";
                const removed = file.deletions ? `-${file.deletions}` : "";
                const room = INNER_WIDTH - added.length - removed.length - 2;
                return (
                  <Stack
                    key={file.path}
                    height={1}
                    flexDirection="row"
                    flexShrink={0}
                    onMouseDown={() => onOpenDiff()}
                  >
                    <Text tone="muted" height={1} flexGrow={1} minWidth={0} wrapMode="none">
                      {truncateStart(inlineTerminalText(file.path), room, capabilities.unicode)}
                    </Text>
                    {added ? <Text tone="diffAdded" height={1}>{` ${added}`}</Text> : null}
                    {removed ? <Text tone="diffRemoved" height={1}>{` ${removed}`}</Text> : null}
                  </Stack>
                );
              })}
            </Section>
          ) : null}
          {pullRequests.length > 0 ? (
            <Section title={t("Pull requests")} count={pullRequests.length}>
              {pullRequests.map((link) => (
                <Stack
                  key={link.url}
                  height={1}
                  flexDirection="row"
                  flexShrink={0}
                  onMouseDown={onOpenPullRequests}
                >
                  <Text
                    height={1}
                    flexShrink={0}
                    tone={
                      link.snapshot?.state === "open"
                        ? "success"
                        : link.snapshot?.state === "closed"
                          ? "danger"
                          : "muted"
                    }
                  >
                    {capabilities.unicode ? "• " : "* "}
                  </Text>
                  <Text height={1} tone="muted" flexGrow={1} minWidth={0} wrapMode="none" truncate>
                    {`#${link.number} ${inlineTerminalText(link.snapshot?.title ?? "")}`}
                  </Text>
                </Stack>
              ))}
            </Section>
          ) : null}
        </Stack>
      </scrollbox>
      <Stack flexDirection="column" flexShrink={0} paddingTop={1}>
        {folder && !card ? (
          <Text tone="muted" height={1} wrapMode="none">
            {truncateStart(folder, INNER_WIDTH, capabilities.unicode)}
          </Text>
        ) : null}
        <ConnectionRow status={connection} machine={machine} onReconnect={onReconnect} />
      </Stack>
    </Stack>
  );
}
