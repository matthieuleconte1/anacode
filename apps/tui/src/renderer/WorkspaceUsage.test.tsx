import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  CheckpointRef,
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ProjectScript,
  type ServerProvider,
  TurnId,
  UsageDay,
  type UsageProviderKind,
} from "@t3tools/contracts";
import type { TextareaRenderable } from "@opentui/core";
import * as Option from "effect/Option";
import { act } from "react";
import { makeClientFixture } from "../testing/clientFixture.ts";
import { createTuiTestDriver, type TuiTestDriver } from "../testing/driver.tsx";
import { workspaceChanges } from "../features/chat/workspaceActions.ts";
import { AppShell } from "./AppShell.tsx";

const copied = vi.hoisted((): string[] => []);
vi.mock("../platform/clipboard.ts", async (original) => ({
  ...(await original<typeof import("../platform/clipboard.ts")>()),
  copyText: (_terminal: unknown, text: string) => copied.push(text) > 0,
}));

const drivers: TuiTestDriver[] = [];
afterEach(async () => {
  await Promise.all(drivers.splice(0).map((driver) => driver.close()));
});

const settle = async (driver: TuiTestDriver) => {
  await act(async () => {
    await new Promise((resolve) => setImmediate(resolve));
  });
  await driver.flush();
};

async function setup(prepare?: (fixture: ReturnType<typeof makeClientFixture>) => void) {
  const fixture = makeClientFixture();
  prepare?.(fixture);
  const driver = await createTuiTestDriver(<AppShell client={fixture.client} />, {
    width: 160,
    height: 46,
    kittyKeyboard: true,
  });
  drivers.push(driver);
  await driver.input.pressKey("RETURN");
  await driver.input.pressKey("RETURN");
  await settle(driver);
  return { driver, fixture };
}

const press = async (driver: TuiTestDriver, id: string, fromRight?: number) => {
  const box = driver.renderer.root.findDescendantById(id)!;
  const x = fromRight === undefined ? box.screenX + 1 : box.screenX + box.width - fromRight;
  await driver.mouse.click(x, box.screenY);
  await settle(driver);
};

const command = async (driver: TuiTestDriver, text: string) => {
  await driver.input.typeText(text);
  await driver.input.pressKey("RETURN");
  await settle(driver);
};

const script = (id: string, name: string): ProjectScript => ({
  id,
  name,
  command: `run ${id}`,
  icon: "play",
  runOnWorktreeCreate: false,
});

describe("workspace in the side panel", () => {
  it("shows where the thread works and what changed", async () => {
    const { driver } = await setup();
    const frame = driver.captureFrame();
    expect(frame).toMatch(/Folder +Local checkout/u);
    expect(frame).toMatch(/Branch +feature/u);
    expect(frame).toMatch(/Changes +not committed +\+2 -1/u);
    expect(frame).toMatch(/Git +Commit changes/u);
  });

  it("opens the folder with a click, and lists the other apps from the arrow", async () => {
    const { driver, fixture } = await setup();
    await press(driver, "workspace-row-open");
    expect(fixture.openedIn).toEqual([{ cwd: "/workspace/alpha", editor: "file-manager" }]);
    await press(driver, "workspace-row-open", 1);
    await press(driver, "workspace-open-cursor");
    expect(fixture.openedIn.at(-1)?.editor).toBe("cursor");
    expect(driver.captureFrame()).toMatch(/Open in +Cursor/u);
  });

  it("runs a project action in a terminal of its own", async () => {
    const { driver, fixture } = await setup((made) => {
      Object.assign(made.projects[0]!, {
        scripts: [script("dev", "Dev server"), script("t", "T")],
      });
    });
    await command(driver, "/run");
    await press(driver, "workspace-run-dev");
    expect(fixture.scriptRuns).toHaveLength(1);
    expect(fixture.scriptRuns[0]).toMatchObject({ command: "run dev" });
    expect(fixture.scriptRuns[0]!.terminalId).toMatch(/^dev-server-/u);
  });
});

describe("side panel shapes", () => {
  const box = (driver: TuiTestDriver, id: string) => driver.renderer.root.findDescendantById(id)!;
  const changedFile = async (
    driver: TuiTestDriver,
    { states }: ReturnType<typeof makeClientFixture>,
  ) => {
    await act(async () =>
      driver.registry.update(states[0]!, (state) => ({
        ...state,
        data: Option.map(state.data, (thread) => ({
          ...thread,
          checkpoints: [
            {
              turnId: TurnId.make("turn"),
              checkpointTurnCount: 1,
              checkpointRef: CheckpointRef.make("ref"),
              status: "ready" as const,
              files: [{ path: "src/menu.ts", kind: "modified", additions: 3, deletions: 1 }],
              assistantMessageId: null,
              completedAt: thread.createdAt,
            },
          ],
        })),
      })),
    );
    await settle(driver);
  };

  it("floats as a card no taller than its content, and expands to list the files", async () => {
    const { driver, fixture } = await setup();
    await changedFile(driver, fixture);
    const card = box(driver, "session-panel");
    expect(card.height).toBeLessThan(25);
    expect(card.screenY + card.height).toBeLessThan(box(driver, "prompt-editor").screenY);
    expect(driver.captureFrame()).not.toContain("Modified Files");
    await press(driver, "session-panel-expand");
    expect(driver.captureFrame()).toMatch(/src\/menu\.ts +\+3 -1/u);
    expect(box(driver, "session-panel").height).toBeGreaterThan(40);
    await press(driver, "session-panel-expand");
    expect(driver.captureFrame()).not.toContain("Modified Files");
  });

  it("keeps the transcript clear of the card", async () => {
    const { driver, fixture } = await setup();
    await act(async () =>
      driver.registry.update(fixture.states[0]!, (state) => ({
        ...state,
        data: Option.map(state.data, (thread) => ({
          ...thread,
          messages: thread.messages.map((message) => ({ ...message, text: "word ".repeat(400) })),
        })),
      })),
    );
    await settle(driver);
    const left = box(driver, "session-panel").screenX;
    const rows = driver.captureFrame().split("\n");
    const written = rows.filter((row) => row.includes("word word"));
    expect(written.length).toBeGreaterThan(10);
    for (const row of written) expect(row.lastIndexOf("word") + 4).toBeLessThan(left);
  });

  it("shows the T3 Code connection, and reconnects with a click", async () => {
    let retries = 0;
    const { driver, fixture } = await setup((made) => {
      Object.assign(made.client, { retry: async () => void retries++ });
    });
    expect(driver.captureFrame()).toContain("T3 Code Connected");
    await press(driver, "session-connection");
    expect(retries).toBe(0);
    await act(async () =>
      driver.registry.update(fixture.client.connection as never, (state: object) => ({
        ...state,
        phase: "backoff",
      })),
    );
    await settle(driver);
    expect(driver.captureFrame()).toContain("T3 Code Reconnecting");
    await press(driver, "session-connection");
    expect(retries).toBe(1);
  });
});

describe("changes opened from the side panel", () => {
  const status = (committed: number) => ({
    ...makeClientFixture().gitStatus.current,
    branchChanges: { baseRef: "origin/main", insertions: 2 + committed, deletions: 1 },
  });
  it("shows the branch, unless nothing in it is committed yet", () => {
    expect(workspaceChanges(status(3))).toMatchObject({ against: "vs main", view: "branch" });
    expect(workspaceChanges(status(0)).view).toBe("working");
  });
});

describe("usage", () => {
  const provider = (driver: string, usedPercent: number) =>
    ({
      instanceId: ProviderInstanceId.make(driver),
      driver: ProviderDriverKind.make(driver),
      enabled: true,
      installed: true,
      status: "ready",
      auth: { status: "authenticated" },
      models: [],
      slashCommands: [],
      skills: [],
      version: null,
      checkedAt: "2026-01-01T00:00:00.000Z",
      usageLimits: {
        checkedAt: "2026-01-01T00:00:00.000Z",
        windows: [{ id: "seven_day", kind: "weekly", label: "Weekly", usedPercent }],
      },
    }) as unknown as ServerProvider;

  it("shows what every account has left", async () => {
    const { driver } = await setup((made) => {
      made.usageLimits.current = new Map([
        [
          EnvironmentId.make("environment"),
          {
            entry: { target: { label: "Test" } },
            serverConfig: { providers: [provider("codex", 16), provider("claudeAgent", 40)] },
          },
        ],
      ]) as never;
    });
    await command(driver, "/usage");
    const frame = driver.captureFrame();
    expect(frame).toMatch(/Weekly +84% left/u);
    expect(frame).toMatch(/Weekly +60% left/u);
  });

  it("shows tokens and price per agent and model, and changes the period", async () => {
    const bucket = (kind: UsageProviderKind, model: string, tokens: number, costUsd: number) => ({
      day: UsageDay.make("2026-01-01"),
      provider: kind,
      model,
      totals: {
        uncachedInputTokens: tokens,
        cachedInputTokens: 0,
        cacheCreationTokens: 0,
        outputTokens: 0,
        reasoningTokens: 0,
      },
      costUsd,
      cacheSavingsUsd: 0,
      costSource: "modelPriced" as const,
      records: 1,
      sessions: 1,
      unpricedRecords: 0,
    });
    const source = (kind: UsageProviderKind) => ({
      fingerprint: { hostId: "host", provider: kind, resolvedHomePath: `/${kind}`, volumeId: "1" },
      status: "ok" as const,
      scannedFiles: 1,
      skippedFiles: 0,
      malformedRecords: 0,
      distinctSessions: 1,
      message: null,
    });
    const { driver, fixture } = await setup((made) => {
      made.usageSummary.current = {
        ...made.usageSummary.current,
        sources: [source("claude"), source("codex")],
        buckets: [bucket("claude", "opus", 3_000_000, 12), bucket("codex", "luna", 1_000_000, 4)],
      };
    });
    await command(driver, "/cost");
    expect(driver.captureFrame()).toContain("$16.00");
    expect(driver.captureFrame()).toMatch(/opus +.*\$12\.00 +75\.0%/u);
    await driver.input.pressKey("ARROW_LEFT");
    await settle(driver);
    expect(driver.captureFrame()).toContain("4M");
    const before = fixture.usageReads.length;
    await driver.input.pressKey("4");
    await settle(driver);
    expect(fixture.usageReads.length).toBeGreaterThan(before);
  });
});

describe("text cursor", () => {
  it("previews a shape in the list, and keeps the chosen one in the message box", async () => {
    const { driver } = await setup();
    const shape = () => {
      const box = driver.renderer.root.findDescendantById("prompt-editor") as TextareaRenderable;
      return box.cursorStyle.style;
    };
    expect(shape()).toBe("block");
    await command(driver, "/cursor");
    await driver.input.pressKey("ARROW_DOWN");
    expect(shape()).toBe("line");
    await driver.input.pressKey("ESCAPE");
    expect(shape()).toBe("block");
    await command(driver, "/cursor");
    await driver.input.pressKey("ARROW_DOWN");
    await driver.input.pressKey("RETURN");
    expect(shape()).toBe("line");
  });
});

describe("message box keys", () => {
  const editor = (driver: TuiTestDriver) =>
    driver.renderer.root.findDescendantById("prompt-editor") as TextareaRenderable;

  it("selects everything with Cmd+A, and typing replaces it", async () => {
    const { driver } = await setup();
    await driver.input.typeText("one two");
    await driver.input.pressKey("a", { super: true });
    expect(editor(driver).getSelectedText()).toBe("one two");
    await driver.input.pressKey("BACKSPACE");
    expect(editor(driver).plainText).toBe("");
  });

  it("copies a selection with Ctrl+C instead of clearing the message", async () => {
    const { driver } = await setup();
    await driver.input.typeText("keep me");
    await driver.input.pressKey("a", { super: true });
    await driver.input.pressKey("c", { ctrl: true });
    expect(editor(driver).plainText).toBe("keep me");
    expect(copied).toEqual(["keep me"]);
    expect(driver.captureFrame()).toContain("Copied to clipboard.");
  });

  it("goes to the ends of the line with Home and End", async () => {
    const { driver } = await setup();
    await driver.input.typeText("bc");
    await driver.input.pressKey("HOME");
    await driver.input.typeText("a");
    await driver.input.pressKey("END");
    await driver.input.typeText("d");
    expect(editor(driver).plainText).toBe("abcd");
  });
});
