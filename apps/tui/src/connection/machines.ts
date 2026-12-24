// @effect-diagnostics nodeBuiltinImport:off - Reads and writes the app's own state directory.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { resolveRemotePairingTarget } from "@t3tools/shared/remote";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import type { Nearby, startNearby } from "../platform/nearby.ts";
import type { Face } from "../ui/face.ts";
import { t } from "../ui/language.ts";
import {
  pairExistingTuiEnvironment,
  waitForTuiEnvironmentReady,
  type ReattachedAuthenticatedTuiEnvironment,
} from "./authenticatedEnvironment.ts";
import { makeTuiCredentialStore } from "./credentialStore.ts";

const Machine = Schema.Struct({ id: Schema.String, label: Schema.String });
export type Machine = typeof Machine.Type;
const decodeMachines = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Machine)));

/** A failure in words meant for the person who asked. */
export class MachineError extends Error {
  override readonly name = "MachineError";
}

type NearbyOptions = Parameters<typeof startNearby>[0];

/** The other computers this app was given a link to, next to the one it runs on. */
export interface TuiMachines {
  /** Null while on this computer. */
  readonly current: string | null;
  /** This computer's name. */
  readonly home: string;
  readonly list: () => Promise<readonly Machine[]>;
  readonly add: (link: string) => Promise<Machine>;
  readonly forget: (id: string) => Promise<void>;
  /** Connects first, so a machine that does not answer leaves the app where it is. */
  readonly open: (id: string | null, face: Face) => Promise<void>;
  /** Absent where another computer cannot be looked for, such as while away from this one. */
  readonly nearby?: (listeners: Pick<NearbyOptions, "onMachines" | "onRequest">) => Nearby;
  /** A link that lets another computer in here once. */
  readonly share: () => Promise<string>;
}

/** The id names a folder, and it comes from the other computer. */
const SAFE_ID = /^[\w-]{1,128}$/u;

/** Any link T3 Code or `anacode --share` gives. Null for anything else. */
export function parseMachineLink(text: string) {
  const link = text.trim();
  if (!/^(?:https?|t3code(?:-[a-z]+)?):\/\/\S+$/iu.test(link)) return null;
  try {
    const { httpBaseUrl, credential } = resolveRemotePairingTarget({ pairingUrl: link });
    const { origin, username, password } = new URL(httpBaseUrl);
    return username || password || !credential ? null : { origin, credential };
  } catch {
    return null;
  }
}

export function makeMachineStore(stateDirectory: string) {
  const directory = NodePath.join(stateDirectory, "machines");
  const index = NodePath.join(directory, "machines.json");
  const list = async (): Promise<readonly Machine[]> => {
    let text: string;
    try {
      text = await NodeFSP.readFile(index, "utf8");
    } catch {
      return [];
    }
    try {
      return decodeMachines(text).filter(({ id }) => SAFE_ID.test(id));
    } catch {
      return [];
    }
  };
  const save = async (machines: readonly Machine[]) => {
    await NodeFSP.mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = `${index}.${process.pid}`;
    await NodeFSP.writeFile(temporary, JSON.stringify(machines), { mode: 0o600 });
    await NodeFSP.rename(temporary, index);
  };
  const remember = async (machine: Machine) => {
    const known = await list();
    const saved = known.find(({ id }) => id === machine.id);
    if (saved?.label === machine.label) return;
    await save(
      saved ? known.map((item) => (item === saved ? machine : item)) : [...known, machine],
    );
  };
  const credentials = (id: string) => {
    if (!SAFE_ID.test(id)) throw new MachineError(t("This machine has an unusable name."));
    return makeTuiCredentialStore({ stateDirectory: NodePath.join(directory, id) });
  };
  return {
    list,
    remember,
    credentials,
    add: async (text: string, homeId: string): Promise<Machine> => {
      const link = parseMachineLink(text);
      if (!link) throw new MachineError(t("This is not a complete T3 Code link."));
      const { descriptor } = await Effect.runPromise(
        waitForTuiEnvironmentReady({ httpBaseUrl: link.origin, maxAttempts: 2 }),
      ).catch(() => {
        throw new MachineError(t("This machine does not answer. Is T3 Code open there?"));
      });
      if (descriptor.environmentId === homeId)
        throw new MachineError(t("This link is for the computer you are on."));
      const paired = await Effect.runPromise(
        pairExistingTuiEnvironment({
          httpBaseUrl: link.origin,
          credential: new TextEncoder().encode(link.credential),
          credentialStore: credentials(descriptor.environmentId),
        }),
      ).catch(() => {
        throw new MachineError(t("The link was refused. It works once, for five minutes."));
      });
      paired.bearer.clear();
      const machine = { id: descriptor.environmentId, label: descriptor.label };
      await remember(machine);
      return machine;
    },
    forget: async (id: string) => {
      await NodeFSP.rm(credentials(id).credentialPath, { force: true });
      await save((await list()).filter((machine) => machine.id !== id));
    },
  };
}

const LinkState = Schema.Struct({
  linked: Schema.Boolean,
  linkRevoked: Schema.optional(Schema.Boolean),
  tunnelHostname: Schema.optional(Schema.String),
});
const PairingToken = Schema.Struct({ credential: Schema.String });
const HOSTNAME = /^[a-z\d](?:[a-z\d.-]*[a-z\d])?$/iu;
const REQUEST_TIMEOUT_MS = 10_000;

const isLoopback = (hostname: string) => ["127.0.0.1", "localhost", "[::1]"].includes(hostname);

/** Where the local network reaches this same T3 Code, or null while it only listens to this computer. */
async function localNetworkOrigin(
  { httpBaseUrl, descriptor }: ReattachedAuthenticatedTuiEnvironment["readiness"],
  fetch: typeof globalThis.fetch,
) {
  const url = new URL(httpBaseUrl);
  if (!isLoopback(url.hostname)) return url.origin;
  const addresses = Object.values(NodeOS.networkInterfaces())
    .flatMap((items) => items ?? [])
    .filter(({ family, internal }) => family === "IPv4" && !internal);
  const origins = await Promise.all(
    addresses.map(async ({ address }) => {
      const origin = `http://${address}:${url.port || "80"}`;
      const found = await Effect.runPromise(
        waitForTuiEnvironmentReady({
          httpBaseUrl: origin,
          maxAttempts: 1,
          probeTimeoutMs: 1_500,
          fetch,
        }),
      ).catch(() => null);
      return found?.descriptor.environmentId === descriptor.environmentId ? origin : null;
    }),
  );
  const reachable = origins.filter((origin) => origin !== null);
  return reachable.find((origin) => /\/\/(?:192\.168|10)\./u.test(origin)) ?? reachable[0] ?? null;
}

/**
 * Lets another computer reach this T3 Code, with a link that works once. T3 Connect comes first: it
 * is encrypted and also works away from home.
 */
export async function createMachineLink(
  { bearer, readiness }: Pick<ReattachedAuthenticatedTuiEnvironment, "bearer" | "readiness">,
  fetch: typeof globalThis.fetch = globalThis.fetch,
): Promise<string> {
  const request = (path: string, body?: object) =>
    Effect.runPromise(
      bearer.use((token) =>
        Effect.promise(async (): Promise<unknown> => {
          const response = await fetch(new URL(path, readiness.httpBaseUrl), {
            method: body ? "POST" : "GET",
            headers: {
              authorization: `Bearer ${token}`,
              ...(body ? { "content-type": "application/json" } : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
            redirect: "error",
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        }),
      ),
    );
  const state = await request("/api/connect/link-state").then(
    Schema.decodeUnknownSync(LinkState),
    () => null,
  );
  const connect =
    state?.linked && !state.linkRevoked && HOSTNAME.test(state.tunnelHostname ?? "")
      ? `https://${state.tunnelHostname}`
      : null;
  const origin = connect ?? (await localNetworkOrigin(readiness, fetch));
  if (!origin)
    throw new MachineError(
      t("Turn on Network access or T3 Connect in T3 Code: Settings, Sharing & access."),
    );
  try {
    const { credential } = Schema.decodeUnknownSync(PairingToken)(
      await request("/api/auth/pairing-token", { label: "Anacode" }),
    );
    return `${origin}/pair#token=${encodeURIComponent(credential)}`;
  } catch {
    throw new MachineError(t("T3 Code did not give a link. Run anacode --pair, then try again."));
  }
}
