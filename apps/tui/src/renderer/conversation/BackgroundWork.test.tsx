import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { act } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { makeClientFixture } from "../../testing/clientFixture.ts";
import { createTuiTestDriver, type TuiTestDriver } from "../../testing/driver.tsx";
import { AppShell } from "../AppShell.tsx";

const drivers: TuiTestDriver[] = [];
afterEach(async () => {
  await Promise.all(drivers.splice(0).map((driver) => driver.close()));
});

const settle = async (driver: TuiTestDriver) => {
  for (let turn = 0; turn < 4; turn += 1) await driver.flush();
};

/** Opens the first conversation with these left running after its turn. */
async function setup(tasks: readonly OrchestrationV2PendingBackgroundTask[], height = 40) {
  const fixture = makeClientFixture();
  Object.assign(fixture.client, {
    threadCapabilities: Atom.make({ repositoryIdentity: false, commandOutputStreaming: true }),
    commandOutput: () =>
      Atom.make(
        AsyncResult.success({
          output: { text: "applying patch 12\n\u001b[32mcompiling\u001b[0m\n" },
          running: true,
        }),
      ),
  });
  const driver = await createTuiTestDriver(<AppShell client={fixture.client} />, {
    width: 110,
    height,
    kittyKeyboard: true,
  });
  drivers.push(driver);
  await driver.input.pressKey("RETURN");
  await driver.input.pressKey("RETURN");
  await act(async () => {
    driver.registry.update(fixture.states[0]!, (state) => ({
      ...state,
      data: Option.map(state.data, (thread) => ({
        ...thread,
        activities: [
          {
            id: "item-1",
            kind: "tool.started",
            summary: "wait",
            tone: "tool",
            turnId: null,
            createdAt: "2026-01-01T00:00:00.000Z",
            payload: {
              id: "item-1",
              type: "command_execution",
              itemType: "command_execution",
              input: "until grep -q compiling build.log; do sleep 5; done",
              status: "inProgress",
              startedAt: "2026-01-01T00:00:00.000Z",
              threadId: thread.id,
              nativeItemRef: { nativeId: "task-1" },
            },
          } as unknown as (typeof thread.activities)[number],
        ],
      })),
    }));
    driver.registry.update(fixture.shell, (shell) => ({
      ...shell,
      snapshot: Option.map(shell.snapshot, (snapshot) => ({
        ...snapshot,
        threads: snapshot.threads.map((thread, index) =>
          index === 0 ? { ...thread, pendingBackgroundTasks: tasks } : thread,
        ),
      })),
    }));
  });
  await settle(driver);
  return { driver, fixture };
}

const press = async (driver: TuiTestDriver, id: string) => {
  const box = driver.renderer.root.findDescendantById(id)!;
  await driver.mouse.click(box.screenX + 3, box.screenY);
  await settle(driver);
};

const WAIT: OrchestrationV2PendingBackgroundTask = {
  kind: "command",
  taskId: "task-1",
  description: "Wait for compilation to start",
  awaited: true,
};

describe("background work", () => {
  it("shows what the agent waits for and since when, and its output on request", async () => {
    const { driver } = await setup([WAIT]);
    expect(driver.captureFrame()).toMatch(
      /• Waiting · Wait for compilation to start +\d+h \d+m +Details +Stop/u,
    );
    // Its tab says the same, instead of looking busy.
    expect(driver.captureFrame().split("\n")[0]).toMatch(/First conversation +Waiting/u);
    expect(driver.captureFrame()).not.toContain("applying patch 12");
    await press(driver, "background-work-details");
    const frame = driver.captureFrame();
    expect(frame).toContain("$ until grep -q compiling build.log");
    expect(frame).toMatch(/applying patch 12 *\n *compiling/u);
    expect(frame).toContain("Reply, / for commands");
    await press(driver, "background-work-details");
    expect(driver.captureFrame()).not.toContain("applying patch 12");
  });

  it("says when it is the reader's turn, also in the tab", async () => {
    const { driver } = await setup([{ ...WAIT, needsUserAction: true }]);
    expect(driver.captureFrame()).toContain("Your turn: see the reply above");
    expect(driver.captureFrame()).not.toContain("Wait for compilation to start");
    expect(driver.captureFrame().split("\n")[0]).toMatch(/First conversation +Your turn/u);
    await press(driver, "background-work-details");
    expect(driver.captureFrame()).toContain("Wait for compilation to start");
  });

  it("stops it once, and says so until it ends", async () => {
    const { driver, fixture } = await setup([WAIT]);
    await press(driver, "background-work-stop");
    await press(driver, "background-work-stop");
    expect(fixture.commands).toHaveLength(1);
    expect(fixture.commands[0]).toMatchObject({ type: "thread.turn.interrupt" });
    expect(driver.captureFrame()).toContain("Stopping...");
  });

  it("counts several, and lists them when opened", async () => {
    const { driver } = await setup([
      WAIT,
      { kind: "command", taskId: "task-2", description: "Dev server" },
    ]);
    expect(driver.captureFrame()).toContain("Waiting · 2 commands");
    await driver.input.typeText("/tasks");
    await driver.input.pressKey("RETURN");
    await settle(driver);
    expect(driver.captureFrame()).toContain("Dev server");
    expect(driver.captureFrame()).toContain("Wait for compilation to start");
  });

  it("keeps the message box on a small screen", async () => {
    const { driver } = await setup([WAIT], 14);
    await press(driver, "background-work-details");
    expect(driver.captureFrame()).toContain("Waiting · Wait for compilation");
    expect(driver.captureFrame()).toContain("Reply, / for commands");
  });
});
