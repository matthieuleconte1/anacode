import { afterEach, expect, it } from "vite-plus/test";
import { startNearby, type Nearby, type NearbyMachine, type NearbyRequest } from "./nearby.ts";

const open: Nearby[] = [];
afterEach(() => {
  for (const nearby of open.splice(0)) nearby.close();
});

/** Two computers on loopback, each knowing the other's port. */
async function pair() {
  const ports = [41_871, 41_872] as const;
  const start = (index: 0 | 1) => {
    const seen = Promise.withResolvers<readonly NearbyMachine[]>();
    const asked = Promise.withResolvers<NearbyRequest>();
    const nearby = startNearby({
      self: { id: `id-${index}`, label: `Computer ${index}\u001b[31m` },
      port: ports[index],
      targets: [{ address: "127.0.0.1", port: ports[index === 0 ? 1 : 0] }],
      onMachines: (machines) => {
        if (machines.length > 0) seen.resolve(machines);
      },
      onRequest: (request) => {
        if (request) asked.resolve(request);
      },
    });
    open.push(nearby);
    return { nearby, seen: seen.promise, asked: asked.promise };
  };
  const laptop = start(0);
  const desktop = start(1);
  // The control character that starts a terminal sequence must not get through.
  expect(await laptop.seen).toEqual([{ id: "id-1", label: "Computer 1[31m" }]);
  await desktop.seen;
  return { laptop, desktop };
}

it("passes the link once the other person accepts, with the same code on both sides", async () => {
  const { laptop, desktop } = await pair();
  const shown = Promise.withResolvers<string>();
  const link = laptop.nearby.ask("id-1", shown.resolve);
  const request = await desktop.asked;
  expect(request.code).toMatch(/^\d{3} \d{3}$/u);
  expect(request.code).toBe(await shown.promise);
  request.accept("https://mac.example.com/pair#token=ABC");
  expect(await link).toBe("https://mac.example.com/pair#token=ABC");
});

it("stops asking after a refusal, and does not let the same computer ask again", async () => {
  const { laptop, desktop } = await pair();
  const first = laptop.nearby.ask("id-1", () => undefined);
  const refused = expect(first).rejects.toThrow("The other computer refused.");
  (await desktop.asked).refuse();
  await refused;
  await expect(laptop.nearby.ask("id-1", () => undefined)).rejects.toThrow("refused");
});
