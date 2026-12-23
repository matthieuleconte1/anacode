import { commandDisplayText } from "@t3tools/client-runtime/work-log/command-label";
import { normalizeTerminalText } from "./terminalText.ts";
import { t } from "../../ui/language.ts";

/** What a tool call did, which decides its mark and whether it folds into an "Explored" summary. */
export type ToolGroup =
  | "read"
  | "search"
  | "fetch"
  | "edit"
  | "command"
  | "agent"
  | "todo"
  | "notice"
  | "tool";

export interface ToolPresentation {
  readonly group: ToolGroup;
  /** The sentence shown for the call. Absolute paths stay absolute until the row is drawn. */
  readonly title: string;
}

/** Tool calls that only look around. Runs of them collapse to one line. */
export const EXPLORATION: ReadonlySet<ToolGroup> = new Set(["read", "search", "fetch"]);

/** What folds in the compact view: every call except the ones that speak to the reader. */
const STANDS_ALONE: ReadonlySet<ToolGroup> = new Set(["agent", "todo", "notice"]);
export const foldsWhenCompact = (group: ToolGroup) => !STANDS_ALONE.has(group);

/** The marks opencode uses, with a fallback for terminals without Unicode. */
export const TOOL_MARKS: Readonly<Record<ToolGroup, readonly [unicode: string, ascii: string]>> = {
  read: ["→", ">"],
  search: ["✱", "*"],
  fetch: ["%", "%"],
  edit: ["←", "<"],
  command: ["$", "$"],
  agent: ["◉", "@"],
  todo: ["☐", "-"],
  notice: ["↳", "-"],
  tool: ["⚙", "+"],
};

export interface ToolCall {
  readonly itemType?: string | undefined;
  readonly toolName?: string | undefined;
  readonly command?: string | undefined;
  /** The server's one-line summary of the call. */
  readonly text: string;
  readonly files: readonly string[];
  readonly payload: Readonly<Record<string, unknown>> | null;
}

const record = (value: unknown): Readonly<Record<string, unknown>> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const inline = (value: string) => normalizeTerminalText(value).replace(/\s+/gu, " ").trim();
const string = (value: unknown) =>
  typeof value === "string" && value.trim() ? inline(value) : undefined;
const count = (value: unknown) => (typeof value === "number" ? value : 0);

/** `mcp__server__do_thing` and `doThing` both read better as words. */
const toolLabel = (name: string) =>
  name
    .replace(/^mcp__/u, "")
    .replace(/__/gu, " ")
    .replace(/_/gu, " ")
    .trim();

export function classifyTool(name: string, itemType: string | undefined): ToolGroup {
  switch (itemType) {
    case "command_execution":
    case "commandExecution":
      return "command";
    case "file_change":
    case "fileChange":
      return "edit";
    case "file_search":
      return "search";
    case "web_search":
      return "search";
    case "subagent":
      return "agent";
    case "todo_list":
      return "todo";
    case "system_notice":
    case "compaction":
    case "handoff":
    case "notification":
    case "run_interrupt_result":
      return "notice";
  }
  const key = name.toLowerCase().replace(/[^a-z]/gu, "");
  if (/^(read|readfile|viewimage|view|notebookread)$/u.test(key)) return "read";
  if (/^(webfetch|fetch)$/u.test(key)) return "fetch";
  if (/^(grep|glob|ls|list|find|websearch|codesearch|toolsearch|search)$/u.test(key))
    return "search";
  if (/^(edit|write|multiedit|notebookedit|applypatch|patch|filechange|writefile)$/u.test(key))
    return "edit";
  if (/^(bash|shell|exec|command|ranacommand)$/u.test(key)) return "command";
  if (/^(task|agent|delegatetask|spawnagent)$/u.test(key)) return "agent";
  if (/^(todowrite|todo|updateplan|taskcreate|taskupdate|tasklist)$/u.test(key)) return "todo";
  return "tool";
}

/** The argument a reader would name the call by, such as a query, URL, or path. */
function mainArgument(input: Readonly<Record<string, unknown>> | null) {
  for (const key of ["query", "pattern", "url", "description", "path", "prompt", "name", "skill"]) {
    const value = string(input?.[key]);
    if (value) return value;
  }
  return Object.values(input ?? {})
    .map(string)
    .find((value) => value !== undefined);
}

const tokens = (value: number) =>
  value >= 1_000 ? `${Math.round(value / 100) / 10}k`.replace(".0k", "k") : String(value);

export function presentTool(call: ToolCall): ToolPresentation {
  const { payload } = call;
  const name = call.toolName ?? "";
  const group = call.command
    ? "command"
    : classifyTool(name || string(payload?.toolName) || "", call.itemType);
  const input = record(payload?.input) ?? record(record(payload?.data)?.input);
  const file = call.files[0];
  const title = ((): string => {
    switch (group) {
      case "command":
        return call.command
          ? normalizeTerminalText(commandDisplayText(call.command)).trim()
          : call.text;
      case "read":
        return `Read ${file ?? string(input?.file_path) ?? mainArgument(input) ?? ""}`.trim();
      case "fetch":
        return `WebFetch ${string(input?.url) ?? mainArgument(input) ?? ""}`.trim();
      case "search": {
        const web = call.itemType === "web_search" || /web/iu.test(name);
        const patterns = Array.isArray(payload?.patterns) ? payload.patterns : [];
        const query =
          string(payload?.pattern) ?? string(patterns.join(", ")) ?? mainArgument(input);
        const results = Array.isArray(payload?.results) ? payload.results.length : 0;
        const label = web
          ? "Web Search"
          : /glob|find|^ls$|list/iu.test(name)
            ? toolLabel(name)
            : "Grep";
        const found = results > 0 ? ` (${results} ${results === 1 ? "match" : "matches"})` : "";
        if (!query && call.text && !name) return `${call.text}${found}`;
        return `${label}${query ? ` "${query}"` : ""}${found}`;
      }
      case "edit": {
        const operation = string(payload?.operation);
        const verb =
          operation === "create" || /^write/iu.test(name)
            ? "Write"
            : operation === "delete"
              ? "Delete"
              : operation === "move"
                ? "Move"
                : "Edit";
        const target = string(payload?.fileName) ?? file ?? string(input?.file_path);
        if (!target) return call.text || verb;
        const additions = count(payload?.additions);
        const deletions = count(payload?.deletions);
        const others = call.files.filter((path) => path !== target).length;
        return `${verb} ${target}${others > 0 ? t` and ${others} more` : ""}${
          additions || deletions ? `  +${additions} -${deletions}` : ""
        }`;
      }
      case "agent":
        return `Agent ${string(input?.description) ?? call.text}`;
      case "todo":
        return t("Todos");
      case "notice": {
        if (call.itemType !== "compaction") return call.text;
        const before = count(payload?.beforeTokenCount);
        const after = count(payload?.afterTokenCount);
        return t`Conversation compacted${before && after ? t` (${tokens(before)} → ${tokens(after)} tokens)` : ""}`;
      }
      case "tool": {
        if (!name || name === call.text) return call.text;
        const argument = mainArgument(input) ?? (call.text !== name ? call.text : undefined);
        return `${toolLabel(name)}${argument ? ` ${argument}` : ""}`;
      }
    }
  })();
  return { group, title: title || call.text };
}

const GROUP_NOUNS: Partial<Record<ToolGroup, readonly [one: string, many: string]>> = {
  read: ["read", "reads"],
  search: ["search", "searches"],
  fetch: ["fetch", "fetches"],
};

/** "3 reads, 2 searches", in the order the kinds first appeared. */
export function countExploration(groups: readonly ToolGroup[]) {
  const counts = new Map<ToolGroup, number>();
  for (const group of groups) counts.set(group, (counts.get(group) ?? 0) + 1);
  return [...counts]
    .map(([group, total]) => `${total} ${t(GROUP_NOUNS[group]?.[total === 1 ? 0 : 1] ?? group)}`)
    .join(", ");
}

const DONE: Partial<Record<ToolGroup, (count: number) => string>> = {
  command: (count) => (count === 1 ? t("ran 1 command") : t`ran ${count} commands`),
  edit: (count) => (count === 1 ? t("changed 1 file") : t`changed ${count} files`),
  read: (count) => (count === 1 ? t("read 1 file") : t`read ${count} files`),
  search: (count) => (count === 1 ? t("searched once") : t`searched ${count} times`),
  fetch: (count) => (count === 1 ? t("opened 1 page") : t`opened ${count} pages`),
};

/** "Ran 3 commands, changed 2 files": T3 Code's wording for a finished run of calls. */
export function summarizeCalls(
  calls: readonly { readonly group: ToolGroup; readonly files?: readonly string[] | undefined }[],
) {
  const groups = new Map<ToolGroup, { count: number; readonly files: Set<string> }>();
  for (const { group, files } of calls) {
    const entry = groups.get(group) ?? { count: 0, files: new Set<string>() };
    groups.set(group, entry);
    // Editing one file five times still changed one file.
    if ((group === "edit" || group === "read") && files?.length)
      for (const file of files) entry.files.add(file);
    else entry.count += 1;
  }
  const text = [...groups]
    .map(([group, entry]) => {
      const total = entry.count + entry.files.size;
      return DONE[group]?.(total) ?? (total === 1 ? t("used 1 tool") : t`used ${total} tools`);
    })
    .join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What a reader who does not code would call each kind of step. The rest are only counted. */
const PLAIN: Partial<Record<ToolGroup | "web", (count: number) => string>> = {
  web: () => t("searched the web"),
  fetch: (count) => t`read ${count === 1 ? t("a web page") : t`${count} web pages`}`,
  read: (count) => t`read ${count === 1 ? t("a file") : t`${count} files`}`,
  edit: (count) => t`wrote ${count === 1 ? t("a file") : t`${count} files`}`,
};

/** "Searched the web, read 3 web pages and 5 other steps": a finished run of calls in one sentence. */
export function describeSteps(
  calls: readonly {
    readonly tool: ToolPresentation;
    readonly files?: readonly string[] | undefined;
  }[],
) {
  const groups = new Map<ToolGroup | "web", { calls: number; readonly files: Set<string> }>();
  for (const { tool, files } of calls) {
    const kind = tool.title.startsWith("Web Search") ? "web" : tool.group;
    const entry = groups.get(kind) ?? { calls: 0, files: new Set<string>() };
    groups.set(kind, entry);
    entry.calls += 1;
    if (tool.group === "edit" || tool.group === "read")
      for (const file of files ?? []) entry.files.add(file);
  }
  const named = [...groups].flatMap(([kind, entry]) => {
    const say = PLAIN[kind];
    return say ? [{ text: say(entry.files.size || entry.calls), calls: entry.calls }] : [];
  });
  const told = named.slice(0, 2);
  const others = calls.length - told.reduce((sum, item) => sum + item.calls, 0);
  const parts = told.map((item) => item.text);
  if (others > 0)
    parts.push(
      parts.length > 0
        ? others === 1
          ? t("1 other step")
          : t`${others} other steps`
        : others === 1
          ? t("took 1 step")
          : t`took ${others} steps`,
    );
  const text =
    parts.length > 1 ? t`${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
