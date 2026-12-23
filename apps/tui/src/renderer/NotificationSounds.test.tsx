import { beforeEach, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import * as Option from "effect/Option";
import { ProjectId, TurnId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { createTuiTestDriver } from "../testing/driver.tsx";
import { makeClientFixture } from "../testing/clientFixture.ts";
import { App } from "./App.tsx";
import { AppShell } from "./AppShell.tsx";

const audio = vi.hoisted(() => ({ play: vi.fn(), stop: vi.fn(), close: vi.fn() }));
vi.mock("../platform/notificationAudio.ts", () => ({ createNotificationAudio: () => audio }));

beforeEach(() => vi.clearAllMocks());

it.each([{ kittyKeyboard: false }, { kittyKeyboard: true }])(
  "mutes and unmutes background alerts from the palette (kitty=$kittyKeyboard)",
  async ({ kittyKeyboard }) => {
    const fixture = makeClientFixture();
    const driver = await createTuiTestDriver(<AppShell client={fixture.client} />, {
      kittyKeyboard,
    });
    try {
      expect(audio.play).not.toHaveBeenCalled();
      const update = async (input: boolean, completed = false) => {
        const shell = driver.registry.get(fixture.client.shell);
        const snapshot = Option.getOrThrow(shell.snapshot);
        await act(async () => {
          driver.registry.set(fixture.shell, {
            ...shell,
            snapshot: Option.some({
              ...snapshot,
              threads: snapshot.threads.map((thread, index) =>
                index !== 1
                  ? thread
                  : {
                      ...thread,
                      hasPendingUserInput: input,
                      latestTurn: completed
                        ? {
                            turnId: TurnId.make("new-completion"),
                            state: "completed" as const,
                            requestedAt: "2026-10-05T12:00:00Z",
                            startedAt: "2026-10-05T12:00:00Z",
                            completedAt: "2026-10-05T12:01:00Z",
                            assistantMessageId: null,
                          }
                        : thread.latestTurn,
                    },
              ),
            }),
          });
        });
        await driver.flush();
      };
      await update(true);
      expect(audio.play).toHaveBeenLastCalledWith("input", "anacode");
      await driver.input.pressKey("p", { ctrl: true });
      await driver.input.typeText("notification sounds");
      expect(driver.captureFrame()).toContain("Turn notification sounds off");
      await driver.input.pressKey("RETURN");
      expect(driver.captureFrame()).toContain("Sounds off.");
      audio.play.mockClear();
      await update(false, true);
      expect(audio.play).not.toHaveBeenCalled();
      await driver.input.pressKey("p", { ctrl: true });
      await driver.input.typeText("notification sounds");
      expect(driver.captureFrame()).toContain("Turn notification sounds on");
      await driver.input.pressKey("RETURN");
      expect(driver.captureFrame()).toContain("Sounds on");
      // Turning them on lets you hear them.
      expect(audio.play).toHaveBeenLastCalledWith("completion", "anacode");
      await update(true);
      expect(audio.play).toHaveBeenLastCalledWith("input", "anacode");
    } finally {
      await driver.close();
    }
    expect(audio.close).toHaveBeenCalledOnce();
  },
);

it("toggles from the composer without changing its draft and passes through to the embedded shell", async () => {
  const fixture = makeClientFixture();
  const driver = await createTuiTestDriver(<AppShell client={fixture.client} />, {
    width: 100,
    height: 28,
  });
  try {
    await driver.input.pressKey("RETURN");
    await driver.input.pressKey("RETURN");
    await driver.input.typeText("keep this draft");
    await driver.input.pressKey("p", { ctrl: true });
    await driver.input.typeText("notification sounds");
    await driver.input.pressKey("RETURN");
    expect(driver.captureFrame()).toContain("Sounds off");
    expect(driver.registry.get(fixture.client.actions.state(fixture.threads[0]!.id)).draft).toBe(
      "keep this draft",
    );
    await driver.input.pressKey("F4");
    await driver.input.pressKey("g", { ctrl: true });
    expect(fixture.terminalWrites).toContain("\x07");
  } finally {
    await driver.close();
  }
});

it.each(["anacode", "attenna"] as const)(
  "sounds only for its own conversations when both sides are open (%s)",
  async (face) => {
    const { client, shell } = makeClientFixture();
    const driver = await createTuiTestDriver(
      <App
        client={{
          ...client,
          scratch: {
            root: Atom.make("/workspace/alpha"),
            ensure: async () => ProjectId.make("alpha"),
          },
        }}
        onInterrupt={() => undefined}
        launch={{ folder: "/workspace/beta", face }}
      />,
      { width: 100, height: 30 },
    );
    const ask = async (chat: boolean) => {
      audio.play.mockClear();
      await act(async () => {
        driver.registry.update(shell, (state) => ({
          ...state,
          snapshot: Option.map(state.snapshot, (snapshot) => ({
            ...snapshot,
            threads: snapshot.threads.map((thread) => ({
              ...thread,
              hasPendingUserInput: (thread.projectId === ProjectId.make("alpha")) === chat,
            })),
          })),
        }));
      });
      await driver.flush();
      return audio.play.mock.calls;
    };
    try {
      expect(await ask(true)).toEqual(face === "attenna" ? [["input", "attenna"]] : []);
      expect(await ask(false)).toEqual(face === "anacode" ? [["input", "anacode"]] : []);
    } finally {
      await driver.close();
    }
  },
);
