import { afterEach, describe, expect, it } from "@effect/vitest";
import { Atom } from "effect/reactivity";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import type { TuiShellState } from "../../connection/models.ts";
import { makeClientFixture } from "../../testing/clientFixture.ts";
import { createTuiTestDriver, type TuiTestDriver } from "../../testing/driver.tsx";
import { AppShell, type LaunchIntent } from "../AppShell.tsx";

const drivers = new Set<TuiTestDriver>();
afterEach(async () => {
  await Promise.all([...drivers].map((driver) => driver.close()));
  drivers.clear();
});

async function start(
  launch: Partial<LaunchIntent> = {},
  options: { readonly cached?: boolean } = {},
) {
  const fixture = makeClientFixture();
  /** Off, the projects shown are the ones saved from the last visit. */
  const live = Atom.make(!options.cached).pipe(Atom.keepAlive);
  const shell = Atom.make((get): TuiShellState => {
    const value = get(fixture.shell);
    return get(live) ? value : { ...value, status: "cached" };
  }).pipe(Atom.keepAlive);
  const client: TuiClient = {
    ...fixture.client,
    shell,
    // The server is on this computer, so the folder the app was started in means something to it.
    runLocalCommand: async () => ({ output: "", exitCode: 0 }),
  };
  const driver = await createTuiTestDriver(
    <AppShell
      client={client}
      initialRoute="home"
      launch={{ folder: "/workspace/beta", ...launch }}
    />,
    { width: 100, height: 30, kittyKeyboard: true },
  );
  drivers.add(driver);
  const settle = async () => {
    for (let turn = 0; turn < 4; turn += 1) await driver.flush();
  };
  await settle();
  return { driver, fixture, settle, connect: () => driver.registry.set(live, true) };
}

describe("home", () => {
  it("starts a conversation in the folder it was opened in with the first message", async () => {
    const { driver, fixture, settle } = await start();
    expect(driver.captureFrame()).toContain("Ask anything...");
    expect(fixture.creationCommands).toHaveLength(0);
    await driver.input.typeText("explain this project");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(fixture.creationCommands).toMatchObject([
      { projectId: "beta", title: "explain this project" },
    ]);
    expect(fixture.commands).toMatchObject([
      { type: "thread.turn.start", message: { text: "explain this project" } },
    ]);
    expect(driver.captureFrame()).toContain("Reply, / for commands");
  });

  it("changes to another project, or to a folder that becomes one with the first message", async () => {
    const { driver, fixture, settle } = await start();
    Object.assign(fixture.client.newProjects, {
      browse: async (_registry: unknown, path: string) => ({
        parentPath: path,
        entries: path === "/workspace/" ? [{ name: "gamma", fullPath: "/workspace/gamma" }] : [],
      }),
    });
    const button = driver.renderer.root.findDescendantById("home-change-folder")!;
    await driver.mouse.click(button.screenX + 1, button.screenY);
    await settle();
    await driver.input.typeText("alpha");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(driver.captureFrame()).toContain("/workspace/alpha");
    await driver.input.typeText("/cd ..");
    await driver.input.pressKey("RETURN");
    await settle();
    await driver.input.pressKey("ESCAPE");
    await driver.input.typeText("/workspace");
    await driver.input.pressKey("RETURN");
    await settle();
    await driver.input.typeText("gamma");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(driver.captureFrame()).toContain("Use this folder");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(driver.captureFrame()).toContain("/workspace/gamma");
    await driver.input.typeText("hello");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(fixture.projects.at(-1)?.workspaceRoot ?? "").toBe("/workspace/gamma");
    expect(fixture.creationCommands).toMatchObject([{ title: "hello" }]);
  });

  it("says so when a folder cannot be read, and stays where it was", async () => {
    const { driver, fixture, settle } = await start();
    Object.assign(fixture.client.newProjects, { browse: () => Promise.reject(new Error("no")) });
    await driver.input.typeText("/cd /nowhere");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(driver.captureFrame()).toContain("Could not read /nowhere.");
    expect(driver.captureFrame()).toContain("Browse folders...");
    await driver.input.pressKey("ESCAPE");
    expect(driver.captureFrame()).toContain("/workspace/beta");
  });

  it("sends the command line's message once the server can take it", async () => {
    const { driver, fixture, settle, connect } = await start(
      { prompt: "explain this project" },
      { cached: true },
    );
    expect(driver.captureFrame()).not.toContain("explain this project");
    expect(fixture.creationCommands).toHaveLength(0);
    connect();
    await settle();
    expect(fixture.creationCommands).toMatchObject([{ projectId: "beta" }]);
    expect(fixture.commands).toMatchObject([
      { type: "thread.turn.start", message: { text: "explain this project" } },
    ]);
  });

  it("opens the folder's last conversation for --continue, and /clear comes back here", async () => {
    const { driver, fixture, settle } = await start({
      folder: "/workspace/alpha",
      open: { type: "continue" },
    });
    expect(driver.captureFrame()).toContain("Visible line 59");
    await driver.input.typeText("/clear");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(driver.captureFrame()).toContain("Ask anything...");
    expect(fixture.commands).toHaveLength(0);
  });

  it("finds a conversation with /resume", async () => {
    const { driver, settle } = await start();
    await driver.input.typeText("/resume other");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(driver.captureFrame()).toContain("Resume a conversation");
    expect(driver.captureFrame()).not.toContain("First conversation");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(driver.captureFrame()).toContain("reply-2");
  });

  it("keeps each conversation in a tab that can be switched, closed, and reopened", async () => {
    const { driver, settle } = await start({
      folder: "/workspace/alpha",
      open: { type: "continue" },
    });
    const bar = () => driver.captureFrame().split("\n")[0]!;
    const key = async (name: string, modifiers: { meta?: boolean; shift?: boolean }) => {
      await driver.input.pressKey(name, modifiers);
      await settle();
    };
    expect(bar()).toContain("First conversation");
    await driver.input.typeText("/resume other");
    await driver.input.pressKey("RETURN");
    await settle();
    await driver.input.pressKey("RETURN");
    await settle();
    expect(bar()).toContain("First conversation");
    expect(driver.captureFrame()).toContain("reply-2");
    await key("1", { meta: true });
    expect(driver.captureFrame()).toContain("Visible line 59");
    await key("n", { meta: true });
    expect(driver.captureFrame()).toContain("Ask anything...");
    expect(driver.renderer.root.findDescendantById("tab-new")).toBeTruthy();
    await key("w", { meta: true });
    expect(driver.captureFrame()).toContain("reply-2");
    await key("w", { meta: true });
    expect(driver.renderer.root.findDescendantById("tab-new")).toBeUndefined();
    expect(driver.captureFrame()).toContain("Visible line 59");
    await key("w", { meta: true, shift: true });
    expect(driver.captureFrame()).toContain("reply-2");
    await driver.input.typeText("/tabs");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(bar()).not.toContain("First conversation");
  });

  it("runs a command after ! in a folder that is no project yet", async () => {
    const { driver, settle } = await start({ folder: "/workspace/new" });
    await driver.input.typeText("!git status");
    await driver.input.pressKey("RETURN");
    await settle();
    expect(driver.captureFrame()).toContain("$ git status · exit 0");
  });
});
