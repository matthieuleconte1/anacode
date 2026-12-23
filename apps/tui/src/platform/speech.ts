// oxlint-disable effecttsgo/node-builtin-import -- Speaking is this program's own child process.
import * as NodeChildProcess from "node:child_process";
import * as HostProcess from "@t3tools/shared/HostProcess";

/** Only macOS has a voice that is always there. Over SSH it would talk to an empty room. */
export function canSpeak(
  platform = HostProcess.Platform.defaultValue(),
  env = HostProcess.Environment.defaultValue(),
) {
  return platform === "darwin" && !env.SSH_CONNECTION && !env.SSH_TTY;
}

/** What a voice should not read out: marks, fences, and addresses. */
export const spokenText = (markdown: string) =>
  markdown
    .replace(/```[\s\S]*?(?:```|$)/gu, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/gu, "$1")
    .replace(/https?:\/\/\S+/gu, "")
    .replace(/^\s*(?:#{1,6}|[-*+>])\s+/gmu, "")
    .replace(/[*_`~|]+/gu, "")
    .trim();

/** Reads aloud until it ends or is stopped. `onEnd` runs once either way. */
export function speak(markdown: string, onEnd: () => void): () => void {
  // The text goes in through stdin, so none of it can be taken for an option.
  const child = NodeChildProcess.spawn("say", ["-f", "-"], {
    stdio: ["pipe", "ignore", "ignore"],
  });
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    onEnd();
  };
  child.once("error", end);
  child.once("close", end);
  child.stdin.on("error", () => undefined);
  child.stdin.end(spokenText(markdown));
  return () => {
    child.kill();
  };
}
