import { afterEach, expect, it } from "vite-plus/test";
import { MachineError, type Machine, type TuiMachines } from "../connection/machines.ts";
import { makeClientFixture } from "../testing/clientFixture.ts";
import { createTuiTestDriver, type TuiTestDriver } from "../testing/driver.tsx";
import { AppShell } from "./AppShell.tsx";

let driver: TuiTestDriver | undefined;
afterEach(async () => {
  await driver?.close();
  driver = undefined;
});

const LINK = "https://mac.example.com/pair#token=ABC";

it("adds a machine from a pasted link, and stays here when one does not answer", async () => {
  const opened: (string | null)[] = [];
  const added: string[] = [];
  let saved: readonly Machine[] = [{ id: "vps", label: "Sleeping VPS" }];
  const machines: TuiMachines = {
    current: null,
    home: "This laptop",
    list: async () => saved,
    add: async (link) => {
      added.push(link);
      const machine = { id: "mac", label: "Studio Mac" };
      saved = [...saved, machine];
      return machine;
    },
    forget: async (id) => {
      saved = saved.filter((machine) => machine.id !== id);
    },
    open: async (id) => {
      opened.push(id);
      if (id === "vps") throw new MachineError("No answer from it");
    },
    share: async () => LINK,
  };
  const fixture = makeClientFixture();
  driver = await createTuiTestDriver(<AppShell client={{ ...fixture.client, machines }} />, {
    width: 110,
    height: 34,
  });
  await driver.flush();
  await driver.input.pressKey("p", { ctrl: true });
  await driver.input.typeText("another computer");
  await driver.input.pressKey("RETURN");
  await driver.flush();
  expect(driver.captureFrame()).toContain("This laptop");
  await driver.input.pressKey("ARROW_DOWN");
  await driver.input.pressKey("RETURN");
  await driver.flush();
  expect(opened).toEqual(["vps"]);
  expect(driver.captureFrame()).toContain("No answer from it");
  await driver.input.pressKey("x", { ctrl: true });
  await driver.flush();
  expect(driver.captureFrame()).not.toContain("Sleeping VPS  ");
  await driver.input.typeText(LINK);
  await driver.flush();
  expect(driver.captureFrame()).toContain("Add this machine");
  await driver.input.pressKey("RETURN");
  await driver.flush();
  expect(added).toEqual([LINK]);
  expect(opened).toEqual(["vps", "mac"]);
});
