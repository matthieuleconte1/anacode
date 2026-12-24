import { afterEach, expect, it } from "vite-plus/test";
import { makeClientFixture } from "../testing/clientFixture.ts";
import { createTuiTestDriver, type TuiTestDriver } from "../testing/driver.tsx";
import { AppShell } from "./AppShell.tsx";

const drivers: TuiTestDriver[] = [];
afterEach(async () => {
  await Promise.all(drivers.splice(0).map((driver) => driver.close()));
});

it("keeps the transparent background when the theme changes", async () => {
  const driver = await createTuiTestDriver(<AppShell client={makeClientFixture().client} />, {
    width: 110,
    height: 36,
    kittyKeyboard: true,
  });
  drivers.push(driver);
  /** How solid the bottom left corner is, from 0 to 255. */
  const solidity = () => driver.captureSpans().lines.at(-1)!.spans[0]!.bg.toInts()[3];
  const palette = async (search: string) => {
    await driver.input.pressKey("p", { ctrl: true });
    await driver.input.typeText(search);
    await driver.input.pressKey("RETURN");
  };
  await driver.flush();
  expect(solidity()).toBe(255);
  await palette("transparent background");
  expect(solidity()).toBe(0);
  await palette("choose theme");
  expect(driver.captureFrame()).toMatch(/Transparent background +On/u);
  await driver.input.typeText("dracula");
  await driver.input.pressKey("RETURN");
  expect(solidity()).toBe(0);
  await palette("choose theme");
  await driver.input.pressKey("TAB", { shift: true });
  expect(driver.captureFrame()).toContain("⇧Tab  Solid");
  await driver.input.pressKey("ESCAPE");
  expect(solidity()).toBe(255);
});
