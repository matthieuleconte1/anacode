import { EDITORS, type EditorId, type VcsStatusResult } from "@t3tools/contracts";
import { t } from "../../ui/language.ts";

const FILE_MANAGERS: Readonly<Record<string, string>> = { darwin: "Finder", win32: "Explorer" };

/** What the folder can be opened in, by the name people know it by. */
export const editorLabel = (editor: EditorId, platform: string) =>
  editor === "file-manager"
    ? (FILE_MANAGERS[platform] ?? t("File manager"))
    : (EDITORS.find((item) => item.id === editor)?.label ?? editor);

/** The one used last, or else the file manager, which every computer has. */
export const preferredEditor = (editors: readonly EditorId[], saved: string | undefined) =>
  editors.find((editor) => editor === saved) ??
  editors.find((editor) => editor === "file-manager") ??
  editors[0] ??
  null;

/** Which changes the diff opens on: one turn, or what Git reports. */
export type DiffStart = "working" | "branch" | number;

/** What differs from the main branch, or from the last commit when the server cannot tell. */
export function workspaceChanges(status: VcsStatusResult): {
  readonly against: string;
  readonly insertions: number;
  readonly deletions: number;
  readonly view: DiffStart;
} {
  const branch = status.branchChanges;
  const { insertions, deletions } = status.workingTree;
  if (branch?.baseRef && !status.isDefaultRef)
    return {
      against: `vs ${branch.baseRef.replace(/^origin\//u, "")}`,
      insertions: branch.insertions,
      deletions: branch.deletions,
      // Git's branch view leaves out what is not committed, so it would be empty here.
      view:
        branch.insertions === insertions && branch.deletions === deletions ? "working" : "branch",
    };
  return { against: t("not committed"), insertions, deletions, view: "working" };
}

/** What Git is waiting for, in a few words. */
export function gitNextStep(status: VcsStatusResult) {
  if (status.hasWorkingTreeChanges) return t("Commit changes");
  if (status.behindCount > 0) return t`Pull ${status.behindCount}`;
  if (status.aheadCount > 0) return t`Push ${status.aheadCount}`;
  return t("Up to date");
}

export function shortCount(value: number) {
  if (value < 1_000) return String(value);
  const thousands = value / 1_000;
  return thousands < 1_000
    ? `${thousands < 10 ? thousands.toFixed(1) : Math.round(thousands)}k`
    : `${(thousands / 1_000).toFixed(1)}M`;
}

/** A name for the terminal a project action runs in, never one that is already in use. */
// oxlint-disable effecttsgo/crypto-random-uuid -- Only has to differ from the thread's other terminals.
export const actionTerminalId = (name: string) =>
  `${
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-|-$/gu, "")
      .slice(0, 24) || "action"
  }-${globalThis.crypto.randomUUID().slice(0, 4)}`;
