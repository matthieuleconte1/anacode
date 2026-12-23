import { describe, expect, it } from "@effect/vitest";
import { MessageId, TurnId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AtomRegistry } from "effect/reactivity";
import { makeClientFixture } from "../testing/clientFixture.ts";
import { runPrint } from "./print.ts";

const time = "2026-01-01T00:00:00.000Z";

/** A server whose turns finish as soon as they start, with `answer` as the agent's reply. */
function answering(answer: string, state: "completed" | "error" = "completed") {
  const registry = AtomRegistry.make();
  const fixture = makeClientFixture(async (command) => {
    if (command.type !== "thread.turn.start") return true;
    const index = fixture.details.findIndex((thread) => thread.id === command.threadId);
    const turnId = TurnId.make("printed-turn");
    registry.update(fixture.states[index]!, (value) => ({
      ...value,
      data: Option.map(value.data, (thread) => ({
        ...thread,
        latestTurn: {
          turnId,
          state,
          requestedAt: time,
          startedAt: time,
          completedAt: time,
          assistantMessageId: MessageId.make("printed"),
        },
        messages: [
          ...thread.messages,
          {
            id: MessageId.make("printed"),
            role: "assistant" as const,
            text: answer,
            turnId,
            streaming: false,
            createdAt: time,
            updatedAt: time,
          },
        ],
      })),
    }));
    return true;
  });
  const out: string[] = [];
  const run = (format: "text" | "json", cwd = "/workspace/alpha") =>
    runPrint({
      client: fixture.client,
      registry,
      cli: { cwd, print: { format }, resume: { type: "continue" } },
      prompt: "and now?",
      signal: new AbortController().signal,
      stdout: (text) => out.push(text),
      stderr: () => undefined,
    });
  return { fixture, out, run };
}

describe("--print", () => {
  it("continues the folder's conversation and prints only the answer", async () => {
    const { fixture, out, run } = answering("All tests pass.\n");
    expect(await run("text")).toBe(0);
    expect(out).toEqual(["All tests pass.\n"]);
    expect(fixture.commands.at(-1)).toMatchObject({
      type: "thread.turn.start",
      message: { text: "and now?" },
    });
  });

  it("reports a failed turn in the exit code and in JSON", async () => {
    const { out, run } = answering("Half done", "error");
    expect(await run("json")).toBe(1);
    expect(JSON.parse(out[0]!)).toMatchObject({
      type: "result",
      is_error: true,
      result: "Half done",
    });
  });

  it("says so when the folder has no conversation to continue", async () => {
    await expect(answering("").run("text", "/somewhere/else")).rejects.toThrow(
      "There is no conversation to continue in this folder.",
    );
  });
});
