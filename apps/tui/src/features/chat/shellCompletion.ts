/** The word being typed in a shell command, and what could finish it. */
export interface ShellWord {
  readonly start: number;
  readonly end: number;
  /** As typed, with its quotes and backslashes. */
  readonly raw: string;
  readonly quote: '"' | "'" | null;
  readonly kind: "command" | "folder" | "path";
  /** Where to look, as typed: "" is the working folder. */
  readonly folder: string;
  readonly name: string;
}

export interface ShellEntry {
  readonly name: string;
  readonly folder: boolean;
}

/** They take a command after them, so what follows is one. */
const WRAPPERS = new Set(["sudo", "time", "exec", "command", "nohup", "env", "xargs", "which"]);
const FOLDER_COMMANDS = new Set(["cd", "pushd", "rmdir"]);
/** Offered before the thousands of others a computer has. */
const COMMON = new Set(
  "brew bun cargo cat cd chmod code cp curl docker echo find gh git grep head kill ls make mkdir mv node npm npx open pip3 pnpm ps pwd python3 rm rg sed ssh tail tar touch yarn".split(
    " ",
  ),
);
const MAX_ENTRIES = 100;

/** Null where only the shell could tell what comes next: options, variables, the middle of a word. */
export function shellWordAt(text: string, cursor: number): ShellWord | null {
  const end = Math.max(0, Math.min(text.length, cursor));
  if (end < text.length && !/\s/u.test(text[end]!)) return null;
  let start = 0;
  let value = "";
  let quote: ShellWord["quote"] = null;
  let command: string | null = null;
  let variable = false;
  const finishWord = (next: number) => {
    if (command === null && value && !WRAPPERS.has(value) && !/^\w+=/u.test(value)) command = value;
    value = "";
    variable = false;
    start = next;
  };
  for (let at = 0; at < end; at += 1) {
    const character = text[at]!;
    if (character === "\\" && quote !== "'") {
      at += 1;
      if (at >= end) return null;
      value += text[at]!;
    } else if (quote) {
      if (character === quote) quote = null;
      else {
        if (character === "$" && quote === '"') variable = true;
        value += character;
      }
    } else if (character === '"' || character === "'") quote = character;
    else if (/[\s<>]/u.test(character)) {
      finishWord(at + 1);
      if (character === "\n") command = null;
    } else if (/[;|&()`]/u.test(character)) {
      finishWord(at + 1);
      command = null;
    } else {
      if (character === "$") variable = true;
      value += character;
    }
  }
  if (variable) return null;
  if (value.startsWith("-")) {
    const equals = text.indexOf("=", start);
    if (equals < 0 || equals >= end) return null;
    start = equals + 1;
    value = value.slice(value.indexOf("=") + 1);
  }
  const slash = value.lastIndexOf("/") + 1;
  return {
    start,
    end,
    raw: text.slice(start, end),
    quote,
    kind:
      command === null && slash === 0 && !/^[~.]/u.test(value)
        ? "command"
        : command !== null && FOLDER_COMMANDS.has(command)
          ? "folder"
          : "path",
    folder: value.slice(0, slash),
    name: value.slice(slash),
  };
}

/** What finishes the word: names that start with it, then names that contain it. */
export function matchShellEntries(
  word: ShellWord,
  entries: readonly ShellEntry[],
): readonly ShellEntry[] {
  const needle = word.name.toLocaleLowerCase();
  const ranked = entries.flatMap((entry) => {
    if (word.kind === "folder" && !entry.folder) return [];
    if (entry.name.startsWith(".") && !needle.startsWith(".")) return [];
    const at = entry.name.toLocaleLowerCase().indexOf(needle);
    if (at < 0 || (at > 0 && (word.kind === "command" || needle.length < 2))) return [];
    const rank =
      at > 0
        ? 3
        : !entry.name.startsWith(word.name)
          ? 2
          : word.kind === "command" && !COMMON.has(entry.name)
            ? 1
            : 0;
    return [{ entry, rank }];
  });
  const matches = ranked
    .toSorted(
      (left, right) =>
        left.rank - right.rank ||
        Number(right.entry.folder) - Number(left.entry.folder) ||
        // The short names are the ones typed by hand.
        (word.kind === "command" ? left.entry.name.length - right.entry.name.length : 0) ||
        left.entry.name.localeCompare(right.entry.name, undefined, { numeric: true }),
    )
    .slice(0, MAX_ENTRIES)
    .map(({ entry }) => entry);
  const only = matches.length === 1 ? matches[0]! : null;
  return only && !only.folder && only.name === word.name ? [] : matches;
}

/** Puts the name in the command so that the shell reads it as it is. */
export function completeShellWord(text: string, word: ShellWord, entry: ShellEntry) {
  const typedFolder = word.raw.slice(0, word.raw.lastIndexOf("/") + 1);
  const name =
    word.quote === "'"
      ? entry.name.replaceAll("'", "'\\''")
      : word.quote === '"'
        ? entry.name.replace(/["\\$`]/gu, "\\$&")
        : entry.name.replace(/[\s"'\\$`!&|;()<>*?[\]{}#~]/gu, "\\$&");
  const before = typedFolder || (word.quote ?? "");
  // A name such as -rf would be read as an option.
  const here = !typedFolder && word.kind !== "command" && entry.name.startsWith("-") ? "./" : "";
  const inserted = `${before}${here}${name}${entry.folder ? "/" : `${word.quote ?? ""} `}`;
  const after = entry.folder ? text.slice(word.end) : text.slice(word.end).replace(/^ /u, "");
  return {
    text: text.slice(0, word.start) + inserted + after,
    cursor: word.start + inserted.length,
  };
}
