// @effect-diagnostics nodeBuiltinImport:off - Hands the terminal to the user's own editor.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";
import { t } from "../ui/language.ts";

/**
 * Opens the text in `$VISUAL` or `$EDITOR` and waits for it to close. The caller gives up the
 * terminal first. Resolves to an error message when the editor could not run.
 */
export function editInExternalEditor(
  text: string,
): { readonly text: string } | { readonly error: string } {
  const editor = NodeProcess.env.VISUAL || NodeProcess.env.EDITOR || "vi";
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-tui-"));
  const file = NodePath.join(directory, "message.md");
  try {
    NodeFS.writeFileSync(file, text, { mode: 0o600 });
    // The setting is a command line of its own, such as "code --wait", so a shell has to read it.
    const result = NodeChildProcess.spawnSync(
      NodeProcess.platform === "win32" ? `${editor} "${file}"` : `${editor} "$T3_TUI_FILE"`,
      { shell: true, stdio: "inherit", env: { ...NodeProcess.env, T3_TUI_FILE: file } },
    );
    if (result.error || result.status !== 0) return { error: t`${editor} did not open.` };
    return { text: NodeFS.readFileSync(file, "utf8").replace(/\r?\n$/u, "") };
  } catch {
    return { error: t("The message could not be opened in an editor.") };
  } finally {
    NodeFS.rmSync(directory, { recursive: true, force: true });
  }
}
