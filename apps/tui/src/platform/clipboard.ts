// @effect-diagnostics nodeBuiltinImport:off - Reaches the system clipboard of this computer.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";

/**
 * Copies through the terminal, and through macOS itself for terminals that ignore the request, such
 * as Terminal.app. Over SSH only the terminal can reach the clipboard the user sees.
 */
export function copyText(
  terminal: { readonly copyToClipboardOSC52: (text: string) => boolean },
  text: string,
): boolean {
  const viaTerminal = terminal.copyToClipboardOSC52(text);
  if (NodeProcess.platform !== "darwin" || NodeProcess.env.SSH_CONNECTION) return viaTerminal;
  const copied = NodeChildProcess.spawnSync("pbcopy", { input: text, timeout: 2_000 });
  return viaTerminal || copied.status === 0;
}

const run = (command: string, args: readonly string[]) =>
  new Promise<Buffer | null>((resolve) => {
    NodeChildProcess.execFile(
      command,
      [...args],
      { encoding: "buffer", maxBuffer: 64 * 1024 * 1024, timeout: 10_000 },
      (error, stdout) => resolve(error ? null : stdout),
    );
  });

/** The picture on this computer's clipboard as PNG, or null. */
async function readClipboardImage(): Promise<Buffer | null> {
  if (NodeProcess.platform === "darwin") {
    // AppleScript prints the bytes as «data PNGf89504E47…».
    const printed = await run("osascript", ["-e", "get the clipboard as «class PNGf»"]);
    const hex = /PNGf([0-9A-F]+)/u.exec(printed?.toString("latin1") ?? "")?.[1];
    return hex ? Buffer.from(hex, "hex") : null;
  }
  if (NodeProcess.platform !== "linux") return null;
  const image = NodeProcess.env.WAYLAND_DISPLAY
    ? await run("wl-paste", ["--type", "image/png"])
    : await run("xclip", ["-selection", "clipboard", "-target", "image/png", "-out"]);
  return image?.length ? image : null;
}

/**
 * Hands over the clipboard's picture as a file that is removed afterwards. False when there is none,
 * which is always so over SSH: the clipboard here is not the one the user copied to.
 */
export async function withClipboardImage(use: (path: string) => Promise<unknown>) {
  if (NodeProcess.env.SSH_CONNECTION) return false;
  const image = await readClipboardImage();
  if (!image) return false;
  const directory = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-tui-"));
  try {
    const path = NodePath.join(directory, "clipboard.png");
    await NodeFSP.writeFile(path, image, { mode: 0o600 });
    await use(path);
    return true;
  } finally {
    await NodeFSP.rm(directory, { recursive: true, force: true });
  }
}
