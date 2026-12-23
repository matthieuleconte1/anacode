import { afterEach, describe, expect, it, vi } from "@effect/vitest";
import { MouseButtons } from "@opentui/core/testing";
import { makeClientFixture } from "../testing/clientFixture.ts";
import { createTuiTestDriver, type TuiTestDriver } from "../testing/driver.tsx";
import { ProjectId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { App } from "./App.tsx";
import { setLanguage } from "../ui/language.ts";

const drivers = new Set<TuiTestDriver>();

afterEach(async () => {
  await Promise.all([...drivers].map((driver) => driver.close()));
  drivers.clear();
});

async function setup() {
  const fixture = makeClientFixture();
  const onInterrupt = vi.fn();
  const driver = await createTuiTestDriver(
    <App client={fixture.client} onInterrupt={onInterrupt} />,
    { width: 80, height: 24 },
  );
  drivers.add(driver);
  return { driver, onInterrupt };
}

async function pressExitTwice(driver: TuiTestDriver) {
  await driver.input.pressKey("c", { ctrl: true });
  await driver.input.pressKey("c", { ctrl: true });
}
async function writeUnsentNote(driver: TuiTestDriver) {
  await driver.input.pressKey("RETURN");
  await driver.input.pressKey("RETURN");
  await driver.input.pressKey("p", { ctrl: true });
  await driver.input.typeText("pull requests list");
  await driver.input.pressKey("RETURN");
  await driver.input.pressKey("RETURN");
  await driver.input.pressKey("TAB");
  await driver.input.pressKey("TAB");
  for (let index = 0; index < 5; index += 1) await driver.input.pressKey("ARROW_DOWN");
  await driver.input.pressKey("n");
  await driver.input.typeText("Keep me.");
  await driver.flush();
  await driver.input.pressKey("RETURN");
}

describe("App exit confirmation", () => {
  it("passes Ctrl+C through while the embedded terminal owns focus", async () => {
    const fixture = makeClientFixture();
    const onInterrupt = vi.fn();
    const driver = await createTuiTestDriver(
      <App client={fixture.client} onInterrupt={onInterrupt} />,
      { width: 96, height: 28, kittyKeyboard: true },
    );
    drivers.add(driver);

    await driver.input.pressKey("RETURN");
    await driver.input.pressKey("RETURN");
    await driver.input.pressKey("F4");
    await driver.input.pressKey("c", { ctrl: true });

    expect(fixture.terminalWrites).toContain("\x03");
    expect(driver.captureFrame()).not.toContain("again to exit");
    expect(onInterrupt).not.toHaveBeenCalled();

    await driver.input.pressKey("\\", { ctrl: true });
    await driver.input.pressKey("c", { ctrl: true });
    expect(driver.captureFrame()).toContain("Press Ctrl+C again to exit");
    await driver.input.pressKey("c", { ctrl: true });
    expect(onInterrupt).toHaveBeenCalledTimes(1);
  });

  it("asks before losing unsent review notes, and cancels by default", async () => {
    const { driver, onInterrupt } = await setup();
    await writeUnsentNote(driver);
    await pressExitTwice(driver);
    expect(driver.captureFrame()).toContain("Exit Anacode?");
    expect(driver.captureFrame()).toContain("agents keep running");
    await driver.input.pressKey("RETURN");
    expect(driver.captureFrame()).not.toContain("Exit Anacode?");
    expect(onInterrupt).not.toHaveBeenCalled();

    await pressExitTwice(driver);
    await driver.input.pressKey("TAB");
    await driver.input.pressKey("RETURN");
    expect(onInterrupt).toHaveBeenCalledTimes(1);
  });

  it("supports cancelling and confirming with the mouse", async () => {
    const { driver, onInterrupt } = await setup();
    await writeUnsentNote(driver);
    await pressExitTwice(driver);
    const cancel = driver.renderer.root.findDescendantById("exit-confirm-cancel");
    expect(cancel).toBeDefined();
    await driver.mouse.click(cancel!.screenX + 1, cancel!.screenY, MouseButtons.LEFT, {
      delayMs: 0,
    });
    expect(driver.captureFrame()).not.toContain("Exit Anacode?");

    await pressExitTwice(driver);
    const quit = driver.renderer.root.findDescendantById("exit-confirm-quit");
    expect(quit).toBeDefined();
    await driver.mouse.click(quit!.screenX + 1, quit!.screenY, MouseButtons.LEFT, { delayMs: 0 });
    expect(onInterrupt).toHaveBeenCalledTimes(1);
  });

  it("treats a second Ctrl+C as confirmation", async () => {
    const { driver, onInterrupt } = await setup();
    await driver.input.pressKey("c", { ctrl: true });
    await driver.input.pressKey("c", { ctrl: true });
    expect(onInterrupt).toHaveBeenCalledTimes(1);
  });

  it("fits the buttons when unsent review notes are named", async () => {
    const { driver } = await setup();
    await writeUnsentNote(driver);
    await pressExitTwice(driver);

    expect(driver.captureFrame()).toContain("Unsent review notes will be lost");
    const dialog = driver.renderer.root.findDescendantById("exit-confirmation")!;
    const quit = driver.renderer.root.findDescendantById("exit-confirm-quit")!;
    expect(quit.screenY).toBeLessThan(dialog.screenY + dialog.height - 1);
  });
});

describe("language", () => {
  afterEach(() => setLanguage("en"));
  it("changes every word on screen at once, and changes back", async () => {
    const { client } = makeClientFixture();
    const driver = await createTuiTestDriver(
      <App
        client={client}
        onInterrupt={() => undefined}
        launch={{ folder: "/workspace/alpha", face: "anacode" }}
      />,
      { width: 120, height: 36, kittyKeyboard: true },
    );
    drivers.add(driver);
    const choose = async (name: string) => {
      await driver.input.typeText("/language");
      await driver.input.pressKey("RETURN");
      await driver.input.typeText(name);
      await driver.input.pressKey("RETURN");
    };
    expect(driver.captureFrame()).toContain("Change folder");
    await choose("Français");
    expect(driver.captureFrame()).toContain("Changer de dossier");
    expect(driver.captureFrame()).toContain("ctrl+p commandes");
    await driver.input.typeText("/he");
    expect(driver.captureFrame()).toContain("Afficher les raccourcis");
    await driver.input.pressKey("ESCAPE");
    for (let index = 0; index < 3; index += 1) await driver.input.pressKey("BACKSPACE");
    await choose("English");
    expect(driver.captureFrame()).toContain("Change folder");
  });
});

describe("the two faces", () => {
  it("switches between Attenna and Anacode, and comes back to the open chat", async () => {
    const { client } = makeClientFixture();
    const driver = await createTuiTestDriver(
      <App
        client={{
          ...client,
          runLocalCommand: async () => ({ output: "", exitCode: 0 }),
          scratch: {
            root: Atom.make("/workspace/alpha"),
            ensure: async () => ProjectId.make("alpha"),
          },
        }}
        onInterrupt={() => undefined}
        launch={{ folder: "/workspace/beta", face: "attenna" }}
      />,
      { width: 120, height: 36, kittyKeyboard: true },
    );
    drivers.add(driver);
    const click = async (id: string) => {
      const target = driver.renderer.root.findDescendantById(id)!;
      await driver.mouse.click(target.screenX + 1, target.screenY, MouseButtons.LEFT, {
        delayMs: 0,
      });
    };

    // The light that greets may still be moving, and it shows between the words.
    const screen = () => driver.captureFrame().replaceAll(/[░▒▓]/gu, " ");

    expect(screen()).toContain("Ask Attenna");
    expect(screen()).not.toContain("/workspace");
    await click("attenna-recent-0");
    expect(screen()).toContain("Reply...");
    expect(driver.renderer.root.findDescendantById("attenna-new")).toBeDefined();

    await driver.input.pressKey("F2");
    expect(screen()).toContain("Ask anything");
    expect(screen()).toContain("/workspace/beta");
    // Chats stay in Attenna: here they would bury the work done in projects.
    await driver.input.typeText("/resume");
    await driver.input.pressKey("RETURN");
    expect(screen()).toContain("Other project conversation");
    expect(screen()).toContain("1 of 1");
    await driver.input.pressKey("ESCAPE");

    await driver.input.pressKey("F2");
    expect(screen()).toContain("Reply...");
    await click("attenna-new");
    await click("attenna-idea-2");
    await driver.input.typeText("cats");
    expect(screen()).toContain("Make a PDF about cats");

    await driver.input.pressKey("p", { ctrl: true });
    await driver.input.typeText("choose the animation");
    await driver.input.pressKey("RETURN");
    expect(screen()).toContain("Veils that curl as in water");
    await driver.input.typeText("curl");
    await driver.input.pressKey("RETURN");
    await driver.input.pressKey("p", { ctrl: true });
    await driver.input.typeText("choose the animation");
    await driver.input.pressKey("RETURN");
    expect(screen()).toContain("● Ink");
  });
});
