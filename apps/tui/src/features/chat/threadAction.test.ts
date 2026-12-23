import { describe, expect, it } from "vite-plus/test";
import { TurnId } from "@t3tools/contracts";
import type { TuiThread } from "../../connection/models.ts";
import { threadAction } from "./threadAction.ts";

const turnId = TurnId.make("turn");
const step = (payload: Record<string, unknown>, kind = "tool.started") => ({
  kind,
  turnId,
  payload: { status: "inProgress", ...payload },
});
const thread = (activities: readonly object[], streaming = false, state = "running") =>
  ({
    latestTurn: { turnId, state },
    session: { status: "running" },
    messages: [{ role: "assistant", streaming }],
    activities,
  }) as unknown as TuiThread;

describe("threadAction", () => {
  it.each([
    ["Running", thread([step({ itemType: "command_execution" })])],
    ["Editing", thread([step({ itemType: "file_change" })])],
    ["Reading", thread([step({ itemType: "dynamic_tool", toolName: "Read" })])],
    ["Agents", thread([step({ itemType: "subagent" })])],
    ["Thinking", thread([step({ itemType: "reasoning" }, "reasoning")])],
    ["Writing", thread([step({ itemType: "file_change", status: "completed" })], true)],
    // The subagent runs this one, not the conversation.
    ["Thinking", thread([step({ itemType: "command_execution", agentId: "helper" })])],
    [null, thread([step({ itemType: "command_execution" })], false, "completed")],
  ])("says %s", (word, value) => {
    expect(threadAction(value)).toBe(word);
  });
});
