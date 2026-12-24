import type { Face } from "../../ui/face.ts";

/** Slash commands the app answers itself, named after Claude Code's where one exists there. */
export type AppCommandName =
  | "anacode"
  | "attenna"
  | "cd"
  | "clear"
  | "close"
  | "animation"
  | "config"
  | "copy"
  | "cost"
  | "diff"
  | "effort"
  | "exit"
  | "fork"
  | "git"
  | "help"
  | "language"
  | "machine"
  | "open"
  | "permissions"
  | "rename"
  | "resume"
  | "rewind"
  | "run"
  | "sidebar"
  | "status"
  | "tabs"
  | "tasks"
  | "terminal"
  | "theme"
  | "transparent"
  | "cursor"
  | "threads"
  | "update"
  | "usage"
  | "verbose"
  | "worktree";

export interface AppCommand {
  readonly name: AppCommandName;
  readonly aliases?: readonly string[];
  readonly detail: string;
  /** Where it means something: in a thread, on the empty home screen, or in both. */
  readonly where?: "thread" | "home";
  /** The one side of the app it belongs to. */
  readonly face?: Face;
}

export const APP_COMMANDS: readonly AppCommand[] = [
  { name: "help", detail: "Show shortcuts and commands." },
  { name: "clear", aliases: ["new", "reset"], detail: "Start a new conversation." },
  {
    name: "cd",
    face: "anacode",
    aliases: ["folder", "directory", "project"],
    detail: "Choose the folder for a new conversation.",
  },
  {
    name: "close",
    detail: "Close this tab. The conversation is kept.",
    where: "thread",
    face: "anacode",
  },
  { name: "resume", aliases: ["continue"], detail: "Open an earlier conversation." },
  { name: "effort", detail: "Choose how hard the model thinks." },
  { name: "permissions", aliases: ["allowed-tools"], detail: "Choose what runs without asking." },
  {
    name: "rewind",
    aliases: ["checkpoint", "undo"],
    detail: "Go back to an earlier message.",
    where: "thread",
  },
  { name: "diff", face: "anacode", detail: "View the changes made here.", where: "thread" },
  { name: "copy", detail: "Copy the last answer.", where: "thread" },
  { name: "rename", detail: "Rename this conversation.", where: "thread" },
  { name: "fork", aliases: ["branch"], detail: "Continue from here in a copy.", where: "thread" },
  {
    name: "status",
    aliases: ["context"],
    detail: "Show version, model, context, and limits.",
  },
  { name: "usage", aliases: ["limits"], detail: "Show what is left on every account." },
  { name: "cost", aliases: ["tokens"], detail: "Show tokens and API price, with charts." },
  { name: "theme", face: "anacode", detail: "Change the colors." },
  {
    name: "transparent",
    face: "anacode",
    detail: "Turn the transparent background on or off.",
  },
  { name: "cursor", detail: "Change the shape of the text cursor." },
  {
    name: "machine",
    aliases: ["machines", "remote", "computer"],
    detail: "Work on another computer, with its conversations.",
  },
  { name: "language", aliases: ["lang", "langue"], detail: "Change the language." },
  {
    name: "animation",
    aliases: ["animations", "light"],
    face: "attenna",
    detail: "Change the light that answers.",
  },
  { name: "update", aliases: ["upgrade"], detail: "Look for a new version." },
  { name: "config", aliases: ["settings", "login"], detail: "Open settings and accounts." },
  { name: "threads", face: "anacode", detail: "Browse every project and conversation." },
  { name: "open", detail: "Open this folder in Finder or an editor.", where: "thread" },
  { name: "run", face: "anacode", detail: "Run one of the project's actions.", where: "thread" },
  {
    name: "git",
    face: "anacode",
    detail: "Commit, push, pull, and switch branches.",
    where: "thread",
  },
  { name: "tabs", face: "anacode", detail: "Show or hide the tabs at the top." },
  {
    name: "verbose",
    detail: "Show every command and its output, or fold them.",
  },
  {
    name: "tasks",
    aliases: ["bashes"],
    detail: "Show what runs in the background.",
    where: "thread",
  },
  { name: "sidebar", face: "anacode", detail: "Show or hide the side panel.", where: "thread" },
  { name: "terminal", face: "anacode", detail: "Open a terminal in this folder.", where: "thread" },
  {
    name: "worktree",
    face: "anacode",
    detail: "Start in a separate Git worktree, or not.",
    where: "home",
  },
  {
    name: "attenna",
    aliases: ["atn"],
    detail: "Switch to Attenna, for anything that is not code.",
    face: "anacode",
  },
  {
    name: "anacode",
    aliases: ["code"],
    detail: "Switch to Anacode, to work on a project.",
    face: "attenna",
  },
  { name: "exit", aliases: ["quit"], detail: "Exit." },
];

export const appCommandsIn = (where: "thread" | "home", face: Face = "anacode") =>
  APP_COMMANDS.filter(
    (command) =>
      (command.where === undefined || command.where === where) &&
      (command.face === undefined || command.face === face),
  );

export interface AppCommandCall {
  readonly name: AppCommandName;
  readonly argument: string;
}

/** Reads a draft that is one of the app's commands, by name or alias, with what follows it. */
export function parseAppCommand(
  draft: string,
  where: "thread" | "home",
  face: Face = "anacode",
): AppCommandCall | null {
  const match = /^\/([a-z-]+)(?:\s+([\s\S]*))?$/u.exec(draft.trim());
  if (!match) return null;
  const command = appCommandsIn(where, face).find(
    (item) => item.name === match[1] || item.aliases?.includes(match[1]!),
  );
  return command ? { name: command.name, argument: match[2]?.trim() ?? "" } : null;
}
