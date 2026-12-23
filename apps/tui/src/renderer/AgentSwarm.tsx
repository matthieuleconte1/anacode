import { isActiveSubagentStatus } from "@t3tools/client-runtime/state/subagentRuntime";

import type { TuiActivity, TuiAgent } from "../connection/models.ts";

import { conversationLines } from "../ui/conversationLines.ts";
import { markdownLines } from "../ui/markdownLines.ts";
import { Panel } from "../ui/Panel.tsx";
import { ConversationText } from "../ui/ShellCommandText.tsx";
import { Stack, Text } from "../ui/primitives.tsx";
import { inlineTerminalText } from "../ui/textLayout.ts";
import { projectRecordedThreadTimeline } from "../features/chat/timeline.ts";
import { useUi } from "../ui/context.tsx";
import { RowSurface } from "../ui/SelectionRow.tsx";
import { t } from "../ui/language.ts";

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function activityBelongsToAgent(activity: TuiActivity, agentId: string): boolean {
  const payload = record(activity.payload);
  return payload?.agentId === agentId || payload?.taskId === agentId;
}

export function agentOutputLines(
  agent: TuiAgent,
  activities: readonly TuiActivity[],
  width: number,
  renderMarkdown = true,
  unicode = true,
) {
  const attributed = activities.filter((activity) => activityBelongsToAgent(activity, agent.id));
  const lines = conversationLines(
    projectRecordedThreadTimeline({ messages: [], activities: attributed }),
    width,
    true,
    new Map(),
    renderMarkdown,
    unicode,
  );
  return lines.length
    ? lines
    : markdownLines(
        agent.error ?? agent.result ?? agent.progress ?? t("No agent output yet."),
        width,
        renderMarkdown,
        unicode,
      ).map((line, index) => ({ ...line, id: `agent:${agent.id}`, line: index }));
}

const swarmRank = (agent: TuiAgent) =>
  isActiveSubagentStatus(agent.status) ? 0 : agent.status === "idle" ? 1 : 2;

/** Running agents first, then idle ones, then finished ones; arrival order within each. */
export const orderSwarmAgents = (agents: readonly TuiAgent[]) =>
  agents.toSorted((a, b) => swarmRank(a) - swarmRank(b));

const statusTone = (status: TuiAgent["status"]) =>
  status === "failed"
    ? ("danger" as const)
    : status === "completed"
      ? ("success" as const)
      : status === "running" || status === "pending" || status === "waiting"
        ? ("accent" as const)
        : ("muted" as const);

export function AgentSwarmPanel({
  agents,
  height,
  cursor,
  active,
  expanded,
  onSelect,
  onToggle,
  onOpen,
}: {
  readonly agents: readonly TuiAgent[];
  readonly height: number;
  readonly cursor: number;
  readonly active: boolean;
  readonly expanded: boolean;
  readonly onSelect: (index: number) => void;
  readonly onToggle: () => void;
  readonly onOpen: (agentId: string) => void;
}) {
  const { capabilities } = useUi();
  const visibleCount = Math.max(1, height - 3);
  const rowCursor = Math.max(0, cursor);
  const start = Math.max(0, Math.min(rowCursor - visibleCount + 1, agents.length - visibleCount));
  return (
    <Panel
      id="agent-swarm"
      title={t`Agent swarm${active ? t(" · Enter opens") : t(" · Tab focus")}`}
      height={height}
      flexShrink={0}
      width="100%"
      borderTone={active ? "borderFocused" : "border"}
      flexDirection="column"
    >
      <RowSurface
        id="agent-swarm-toggle"
        height={1}
        selected={active && cursor === -1}
        onMouseDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          onSelect(-1);
          onToggle();
        }}
      >
        <Text height={1} strong={active && cursor === -1} wrapMode="none">
          {t`${expanded ? (capabilities.unicode ? "▾" : "v") : capabilities.unicode ? "▸" : ">"} Agents (${agents.length})`}
        </Text>
      </RowSurface>
      {expanded
        ? agents.slice(start, start + visibleCount).map((agent, offset) => {
            const index = start + offset;
            const selected = active && index === cursor;
            const model = [agent.model, agent.effort].filter(Boolean).join(" · ");
            return (
              <RowSurface
                key={agent.id}
                id={`agent-row-${agent.id}`}
                height={1}
                selected={selected}
                flexDirection="row"
                onMouseDown={(event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  event.stopPropagation();
                  onSelect(index);
                  onOpen(agent.id);
                }}
              >
                <Text
                  height={1}
                  flexGrow={1}
                  minWidth={0}
                  strong={selected}
                  wrapMode="none"
                  truncate
                >
                  {`${selected && !capabilities.color ? ">" : " "} ${inlineTerminalText(agent.title)}`}
                </Text>
                <Text height={1} flexShrink={0} tone="muted" wrapMode="none">
                  {model ? ` ${inlineTerminalText(model)} · ` : " "}
                </Text>
                <Text height={1} flexShrink={0} tone={statusTone(agent.status)} wrapMode="none">
                  {agent.status}
                </Text>
              </RowSurface>
            );
          })
        : null}
    </Panel>
  );
}

export function AgentOutputOverlay({
  agent,
  activities,
  width,
  height,
  start,
  onScroll,
  onClose,
  selectionAt,
  status,
  onOpenLinkMenu,
  renderMarkdown,
  onToggleMarkdown,
}: {
  readonly agent: TuiAgent;
  readonly activities: readonly TuiActivity[];
  readonly width: number;
  readonly height: number;
  readonly start: number;
  readonly onScroll: (next: number) => void;
  readonly onClose: () => void;
  readonly selectionAt?: (row: number) => { start: number; end: number } | undefined;
  readonly status?: string;
  readonly renderMarkdown: boolean;
  readonly onToggleMarkdown: () => void;
  readonly onOpenLinkMenu?:
    | ((href: string, position: { x: number; y: number }) => void)
    | undefined;
}) {
  const { capabilities } = useUi();
  const lines = agentOutputLines(
    agent,
    activities,
    Math.max(1, width - 4),
    renderMarkdown,
    capabilities.unicode,
  );
  const count = Math.max(1, height - 4);
  const maxStart = Math.max(0, lines.length - count);
  const resolvedStart = Math.max(0, Math.min(maxStart, start));
  return (
    <Panel
      id="agent-output-overlay"
      position="absolute"
      top={0}
      left={0}
      zIndex={80}
      width="100%"
      height="100%"
      title={t`Agent: ${inlineTerminalText(agent.title)}`}
      titleHint={t("esc")}
      borderTone="borderFocused"
      flexDirection="column"
    >
      <Stack height={1} flexShrink={0} flexDirection="row">
        <Text flexGrow={1} tone={statusTone(agent.status)} strong wrapMode="none" truncate>
          {agent.status}
          {status ? ` · ${status}` : ""}
        </Text>
        <Text
          id="agent-output-markdown-toggle"
          flexShrink={0}
          tone="muted"
          onMouseDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            onToggleMarkdown();
          }}
        >
          {renderMarkdown ? t("alt+m raw  ") : t("alt+m rendered  ")}
        </Text>
        <Text
          id="agent-output-close"
          flexShrink={0}
          tone="muted"
          onMouseDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }}
        >
          {t("close")}
        </Text>
      </Stack>
      <Stack
        id="agent-output-history"
        flexGrow={1}
        flexDirection="column"
        overflow="hidden"
        onMouseScroll={(event) => {
          const direction = event.scroll?.direction;
          if (direction !== "up" && direction !== "down") return;
          const distance = Math.max(3, Math.round(Math.abs(event.scroll?.delta ?? 1)));
          onScroll(resolvedStart + (direction === "up" ? -distance : distance));
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        {lines.slice(resolvedStart, resolvedStart + count).map((line, offset) => (
          <ConversationText
            key={`${line.id}:${line.line}`}
            line={line}
            onOpenLinkMenu={onOpenLinkMenu}
            selection={selectionAt?.(resolvedStart + offset)}
          />
        ))}
      </Stack>
    </Panel>
  );
}
