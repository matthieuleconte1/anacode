// @effect-diagnostics nodeBuiltinImport:off - Reads folders of this computer for a command typed here.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";
import type { ShellEntry } from "../features/chat/shellCompletion.ts";

const BUILTINS = ["cd", "echo", "eval", "export", "pwd", "source", "test", "type", "unset"];

/** A name with a line break or an escape could run something once it is in the command. */
const isPlain = (name: string) => !/\p{Cc}/u.test(name);

/** The files of a folder written as in a shell. Empty when it cannot be read. */
export async function listShellFolder(folder: string, cwd: string): Promise<readonly ShellEntry[]> {
  const path = NodePath.resolve(cwd, folder.replace(/^~(?=\/)/u, NodeOS.homedir()));
  const entries = await NodeFSP.readdir(path, { withFileTypes: true }).catch(() => []);
  return Promise.all(
    entries
      .filter((entry) => isPlain(entry.name))
      .map(async (entry) => ({
        name: entry.name,
        folder:
          entry.isDirectory() ||
          (entry.isSymbolicLink() &&
            (await NodeFSP.stat(NodePath.join(path, entry.name)).then(
              (target) => target.isDirectory(),
              () => false,
            ))),
      })),
  );
}

/** Every program on the PATH, and what the shell itself answers to. */
export async function listShellCommands(): Promise<readonly ShellEntry[]> {
  const folders = new Set((NodeProcess.env.PATH ?? "").split(NodePath.delimiter).filter(Boolean));
  const names = await Promise.all(
    [...folders].map((folder) => NodeFSP.readdir(folder).catch((): string[] => [])),
  );
  return [...new Set([...BUILTINS, ...names.flat()])]
    .filter(isPlain)
    .map((name) => ({ name, folder: false }));
}
