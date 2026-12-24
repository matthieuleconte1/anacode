// @effect-diagnostics nodeBuiltinImport:off - Runs this copy's own update script.
import * as NodeChildProcess from "node:child_process";
import * as NodeURL from "node:url";
import { Atom, type AtomRegistry } from "effect/reactivity";

export const UPDATE_MODES = ["auto", "notify", "off"] as const;
export type UpdateMode = (typeof UPDATE_MODES)[number];

export interface UpdateState {
  /** Null in a copy that does not update itself, such as a developer's checkout. */
  readonly mode: UpdateMode | null;
  /** The version that can be installed, once a check found one. */
  readonly ready: string | null;
}

/** Runs `update.sh` and gives what it printed. Rejects when it failed. */
export type RunUpdateScript = (args: readonly string[]) => Promise<string>;

const SCRIPT = NodeURL.fileURLToPath(new URL("../../../../update.sh", import.meta.url));
const TIMEOUT_MS = 60_000;

const runScript: RunUpdateScript = (args) =>
  new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      "bash",
      [SCRIPT, ...args],
      { encoding: "utf8", timeout: TIMEOUT_MS },
      (error, stdout) => (error ? reject(error) : resolve(stdout.trim())),
    );
  });

const isMode = (value: string | undefined): value is UpdateMode =>
  UPDATE_MODES.some((mode) => mode === value);

/**
 * Finds new versions while the app runs. Installing waits for the next start, because an app that
 * is open still loads its own files.
 */
export function makeSelfUpdate(updatedTo: string | null = null, run = runScript) {
  const state = Atom.make<UpdateState>({ mode: null, ready: null }).pipe(Atom.keepAlive);
  const check = async (registry: AtomRegistry.AtomRegistry, force = false) => {
    const [mode, version] = (await run(["check", ...(force ? ["--force"] : [])])).split(" ");
    const next: UpdateState = {
      mode: isMode(mode) ? mode : null,
      ready: version && version !== "-" ? version : null,
    };
    registry.set(state, next);
    return next;
  };
  return {
    state,
    /** The version this start installed, or null. */
    updatedTo,
    check,
    /** Has the next start install what `check` found. */
    accept: () => run(["accept"]),
    setMode: async (registry: AtomRegistry.AtomRegistry, mode: UpdateMode) => {
      registry.update(state, (current) => ({ ...current, mode }));
      await run(["mode", mode]);
    },
  };
}
export type SelfUpdate = ReturnType<typeof makeSelfUpdate>;
