import { useEffect, useMemo, useState } from "react";
import {
  matchShellEntries,
  shellWordAt,
  type ShellEntry,
} from "../../features/chat/shellCompletion.ts";
import { listShellCommands, listShellFolder } from "../../platform/shellEntries.ts";

const NOTHING: readonly ShellEntry[] = [];

/** What could finish the word under the cursor. A null folder means commands do not run here. */
export function useShellCompletion(text: string, cursor: number, cwd: string | null) {
  const word = useMemo(
    () => (cwd === null ? null : shellWordAt(text, cursor)),
    [text, cursor, cwd],
  );
  const place = word ? (word.kind === "command" ? "command" : `in ${word.folder}`) : null;
  const folder = word?.folder ?? "";
  const start = word?.start;
  const [listed, setListed] = useState<{
    readonly place: string | null;
    readonly entries: readonly ShellEntry[];
  }>({ place: null, entries: NOTHING });
  // Read again for every new word, since the command before it may have changed the folder.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Reads folders of this computer.
  useEffect(() => {
    if (place === null || cwd === null) return;
    let cancelled = false;
    const reading = place === "command" ? listShellCommands() : listShellFolder(folder, cwd);
    void reading.then((entries) => {
      if (!cancelled) setListed({ place, entries });
    });
    return () => {
      cancelled = true;
    };
  }, [place, folder, cwd, start]);
  const entries = useMemo(
    () => (word && listed.place === place ? matchShellEntries(word, listed.entries) : NOTHING),
    [word, listed, place],
  );
  return { word, entries };
}
