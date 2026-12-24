import { afterEach, describe, expect, it } from "vite-plus/test";
import { AppShell } from "../renderer/AppShell.tsx";
import { makeClientFixture } from "../testing/clientFixture.ts";
import { createTuiTestDriver, type TuiTestDriver } from "../testing/driver.tsx";
import { makeSelfUpdate } from "./selfUpdate.ts";

const drivers: TuiTestDriver[] = [];
afterEach(async () => {
  await Promise.all(drivers.splice(0).map((driver) => driver.close()));
});

/** Opens the app over a copy where the script would print this. */
async function open(printed: string, updatedTo: string | null = null) {
  const calls: string[] = [];
  const updates = makeSelfUpdate(updatedTo, async (args) => {
    calls.push(args.join(" "));
    return printed;
  });
  const driver = await createTuiTestDriver(
    <AppShell client={{ ...makeClientFixture().client, updates }} />,
    { width: 120, height: 36, kittyKeyboard: true },
  );
  drivers.push(driver);
  await driver.flush();
  return { driver, calls };
}

describe("updates", () => {
  it.each([
    ["auto 1.4.0", null, "Version 1.4.0 is ready."],
    ["notify 1.4.0", null, "Version 1.4.0 is out. Type /update"],
    ["auto -", "1.4.0", "Updated to version 1.4.0."],
  ])("%s, updated to %s: %s", async (printed, updatedTo, notice) => {
    const { driver, calls } = await open(printed, updatedTo);
    expect(driver.captureFrame()).toContain(notice);
    expect(calls).toEqual(["check"]);
  });

  it("stays quiet when there is nothing new", async () => {
    expect((await open("auto -")).driver.captureFrame()).not.toMatch(/version \d/iu);
  });

  it("changes how it updates from the settings", async () => {
    const { driver, calls } = await open("auto -");
    await driver.input.pressKey(",");
    for (let step = 0; !driver.captureSelection().includes("> Updates") && step < 20; step += 1) {
      await driver.input.pressKey("ARROW_DOWN");
    }
    expect(driver.captureSelection()).toContain("> Updates: Automatic");
    await driver.input.pressKey("RETURN");
    await driver.flush();
    expect(calls).toContain("mode notify");
    expect(driver.captureFrame()).toContain("Updates: Only tell me");
  });
});
