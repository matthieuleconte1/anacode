// @effect-diagnostics nodeBuiltinImport:off - Uses a real temporary state directory.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { TuiBearerSession } from "./authenticatedEnvironment.ts";
import { createMachineLink, makeMachineStore, parseMachineLink } from "./machines.ts";

let directory: string;
beforeEach(async () => {
  directory = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "anacode-machines-"));
});
afterEach(() => NodeFSP.rm(directory, { recursive: true }));

it("reads direct and hosted links, and nothing else", () => {
  const target = { origin: "https://mac.example.com", credential: "ABC" };
  expect(parseMachineLink(" https://mac.example.com/pair#token=ABC\n")).toEqual(target);
  expect(
    parseMachineLink("https://app.t3.codes/pair?host=https%3A%2F%2Fmac.example.com#token=ABC"),
  ).toEqual(target);
  for (const text of ["", "mac", "https://mac.example.com/", "https://u:p@mac.example.com/#token="])
    expect(parseMachineLink(text)).toBeNull();
});

it("remembers machines, renames them, and forgets them with their credential", async () => {
  const store = makeMachineStore(directory);
  await store.remember({ id: "mac", label: "Mac" });
  await store.remember({ id: "vps", label: "VPS" });
  await store.remember({ id: "mac", label: "Studio" });
  expect(await store.list()).toEqual([
    { id: "mac", label: "Studio" },
    { id: "vps", label: "VPS" },
  ]);
  await store.forget("mac");
  expect(await store.list()).toEqual([{ id: "vps", label: "VPS" }]);
  // The id comes from the other computer and names a folder here.
  expect(() => store.credentials("../..")).toThrow();
});

const environment = (state: object) => {
  const calls: string[] = [];
  const fetch: typeof globalThis.fetch = async (input) => {
    const { pathname } = new URL(String(input));
    if (pathname.startsWith("/api/")) calls.push(pathname);
    else return Response.error();
    return Response.json(pathname.endsWith("link-state") ? state : { credential: "ONCE" });
  };
  const target = {
    bearer: new TuiBearerSession("secret", 60),
    readiness: { httpBaseUrl: "http://127.0.0.1:3773", descriptor: { environmentId: "mac" } },
  } as unknown as Parameters<typeof createMachineLink>[0];
  return { calls, link: () => createMachineLink(target, fetch) };
};

it("gives a link only while another computer can reach this one", async () => {
  const on = environment({ linked: true, tunnelHostname: "mac.example.com" });
  expect(await on.link()).toBe("https://mac.example.com/pair#token=ONCE");
  const off = environment({ linked: false });
  await expect(off.link()).rejects.toThrow("Turn on Network access");
  // No credential may be left behind for an address that does not exist.
  expect(off.calls).toEqual(["/api/connect/link-state"]);
});
