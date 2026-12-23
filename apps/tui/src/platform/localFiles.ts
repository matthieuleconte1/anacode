// oxlint-disable effecttsgo/node-builtin-import -- Opening a file is this program's own child process.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { isDocument } from "../features/chat/answerFiles.ts";

export function isLocalFile(path: string) {
  return NodeFS.statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

/** Opens a document in its app. Anything that might run is only shown in its folder. */
export function fileCommand(
  path: string,
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
): { readonly command: string; readonly args: readonly string[] } | null {
  if (env.SSH_CONNECTION || env.SSH_TTY) return null;
  const open = isDocument(path);
  if (platform === "darwin") return { command: "open", args: open ? [path] : ["-R", path] };
  if (platform === "win32")
    return { command: "explorer.exe", args: [open ? path : `/select,${path}`] };
  if (platform === "linux" && (env.DISPLAY || env.WAYLAND_DISPLAY))
    return { command: "xdg-open", args: [open ? path : NodePath.dirname(path)] };
  return null;
}

export async function openLocalFile(path: string): Promise<boolean> {
  const launch = fileCommand(
    path,
    HostProcess.Platform.defaultValue(),
    HostProcess.Environment.defaultValue(),
  );
  if (!launch) return false;
  return new Promise((resolve) => {
    const child = NodeChildProcess.spawn(launch.command, [...launch.args], {
      detached: true,
      stdio: "ignore",
    });
    child.once("error", () => resolve(false));
    child.once("spawn", () => {
      child.unref();
      resolve(true);
    });
  });
}
