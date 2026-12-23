// @effect-diagnostics nodeBuiltinImport:off - Runs a command the user typed, on this computer.
import * as NodeChildProcess from "node:child_process";
import * as NodeProcess from "node:process";

const MAX_OUTPUT = 200_000;
const TIMEOUT_MS = 10 * 60_000;

export interface LocalCommandResult {
  readonly output: string;
  /** Null when the command was stopped. */
  readonly exitCode: number | null;
}

export type RunLocalCommand = (
  command: string,
  cwd: string,
  signal: AbortSignal,
) => Promise<LocalCommandResult>;

/** Runs the command in the user's own shell. Output past the limit keeps its end, where errors are. */
export const runLocalCommand: RunLocalCommand = (command, cwd, signal) =>
  new Promise((resolve) => {
    const windows = NodeProcess.platform === "win32";
    const shell = windows
      ? (NodeProcess.env.ComSpec ?? "cmd.exe")
      : (NodeProcess.env.SHELL ?? "/bin/sh");
    const child = NodeChildProcess.spawn(
      shell,
      windows ? ["/d", "/s", "/c", command] : ["-c", command],
      {
        cwd,
        // Its own group, so stopping it also stops what it started.
        detached: !windows,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let output = "";
    const append = (chunk: string) => {
      output = (output + chunk).slice(-MAX_OUTPUT);
    };
    child.stdout.setEncoding("utf8").on("data", append);
    child.stderr.setEncoding("utf8").on("data", append);
    const stop = () => {
      if (child.pid === undefined || child.exitCode !== null) return;
      try {
        if (windows) child.kill();
        else NodeProcess.kill(-child.pid, "SIGTERM");
      } catch {
        child.kill();
      }
    };
    // @effect-diagnostics-next-line globalTimers:off - A limit tied to this process's lifetime.
    const timer = setTimeout(stop, TIMEOUT_MS);
    const finish = (result: LocalCommandResult) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      resolve(result);
    };
    signal.addEventListener("abort", stop, { once: true });
    child.once("error", (error) => finish({ output: error.message, exitCode: 127 }));
    child.once("close", (exitCode) => finish({ output, exitCode }));
    if (signal.aborted) stop();
  });
