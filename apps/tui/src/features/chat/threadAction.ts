import type { TuiThread } from "../../connection/models.ts";
import { classifyTool, type ToolGroup } from "./toolPresentation.ts";
import { t } from "../../ui/language.ts";

const TOOL_ACTIONS: Readonly<Record<ToolGroup, string>> = {
  read: "Reading",
  search: "Searching",
  fetch: "Searching",
  edit: "Editing",
  command: "Running",
  agent: "Agents",
  todo: "Planning",
  notice: "Working",
  tool: "Working",
};

/** One word for what the agent is doing right now, or null while no turn runs. */
export function threadAction(thread: TuiThread | null): string | null {
  const turn = thread?.latestTurn;
  if (!thread || turn?.state !== "running") return null;
  if (thread.session?.status === "starting") return "Starting";
  const tool = thread.activities.findLast(({ turnId, payload }) => {
    const item = payload as { readonly status?: string; readonly agentId?: string } | null;
    // A subagent's own steps are not what this conversation is doing.
    return turnId === turn.turnId && item?.status === "inProgress" && !item.agentId;
  });
  if (tool && tool.kind !== "reasoning") {
    const item = tool.payload as { readonly toolName?: string; readonly itemType?: string };
    return TOOL_ACTIONS[classifyTool(item.toolName ?? "", item.itemType)];
  }
  const last = thread.messages.at(-1);
  return last?.role === "assistant" && last.streaming ? "Writing" : "Thinking";
}

/** The same step, in words for someone who is not reading code. */
const PLAIN_ACTIONS: { readonly [Action in string]?: string } = {
  Starting: "Getting ready",
  Editing: "Writing a file",
  Running: "Working",
  Agents: "Working with helpers",
};
export const plainThreadAction = (thread: TuiThread | null) => {
  const action = threadAction(thread) ?? "Working";
  return t(PLAIN_ACTIONS[action] ?? action);
};
