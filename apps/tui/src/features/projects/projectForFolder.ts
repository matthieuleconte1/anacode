import type { OrchestrationProjectShell } from "@t3tools/contracts";
import { displayPath } from "../../ui/displayPath.ts";

/** The project a folder belongs to: its own, or the closest one that contains it. */
export function projectForFolder(
  projects: readonly OrchestrationProjectShell[],
  folder: string,
): OrchestrationProjectShell | null {
  return (
    projects
      .filter(
        ({ workspaceRoot }) =>
          folder === workspaceRoot ||
          // A project on the home folder itself would swallow every folder in it.
          (displayPath(workspaceRoot) !== "~" &&
            folder.startsWith(`${workspaceRoot.replace(/\/$/u, "")}/`)),
      )
      .toSorted((left, right) => right.workspaceRoot.length - left.workspaceRoot.length)[0] ?? null
  );
}
