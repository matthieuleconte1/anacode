import type { ServerProvider } from "@t3tools/contracts";
import { appCommandsIn, type AppCommandName } from "./appCommands.ts";
import type { Face } from "../../ui/face.ts";
import { planModeProblem } from "./composerModes.ts";
import { t } from "../../ui/language.ts";

export type ComposerCommand = { readonly name: string; readonly detail: string } & (
  | { readonly kind: "model" }
  /** Answered by the app without reaching the agent. */
  | { readonly kind: "app"; readonly command: AppCommandName }
  | { readonly kind: "mode"; readonly mode: "plan" | "default" }
  /** Runs right away as its own turn. */
  | { readonly kind: "run" }
  /** Goes into the draft, because the provider's command may take arguments. */
  | { readonly kind: "text" }
);

/** The `/` commands to offer: the app's own, then the provider's, without repeats. */
export function composerCommands(
  provider: ServerProvider | undefined,
  options: {
    readonly sideChats?: boolean;
    readonly where?: "thread" | "home";
    readonly face?: Face;
  } = {},
): readonly ComposerCommand[] {
  const appCommands = appCommandsIn(options.where ?? "thread", options.face);
  const app = appCommands.map((command): ComposerCommand => ({
    name: command.name,
    kind: "app",
    command: command.name,
    detail: t(command.detail),
  }));
  const own: ComposerCommand[] = [
    ...app.slice(0, 3),
    { name: "model", kind: "model", detail: t("Choose the model.") },
    ...(planModeProblem(provider)
      ? []
      : [
          {
            name: "plan",
            kind: "mode",
            mode: "plan",
            detail: t("Plan the work before making changes."),
          } as const,
        ]),
    { name: "default", kind: "mode", mode: "default", detail: t("Work on the task normally.") },
    ...(options.sideChats
      ? ([
          {
            name: "side",
            kind: "text",
            detail: t("Ask a side question in its own chat, without interrupting this one."),
          },
          { name: "btw", kind: "text", detail: t("Same as /side.") },
        ] as const)
      : []),
    ...app.slice(3),
  ];
  const names = new Set([
    ...own.map((command) => command.name),
    ...appCommands.flatMap((command) => command.aliases ?? []),
  ]);
  const fromProvider = (provider?.slashCommands ?? []).flatMap((command): ComposerCommand[] => {
    if (names.has(command.name)) return [];
    names.add(command.name);
    return [
      {
        name: command.name,
        // /compact takes no arguments and is what the context meter offers in the GUI.
        kind: command.name === "compact" ? "run" : "text",
        detail: command.description ?? t("Provider command."),
      },
    ];
  });
  return [...own, ...fromProvider];
}

/** Lower is better: the start of the name, then an alias, then anywhere in it, then the description. */
export function commandMatch(
  item: { readonly name: string; readonly detail: string },
  query: string,
): number | null {
  if (!query) return 0;
  const name = item.name.toLocaleLowerCase();
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  const aliases = appCommandsIn("thread").find((command) => command.name === name)?.aliases;
  if (aliases?.some((alias) => alias.startsWith(query))) return 2;
  if (name.includes(query)) return 3;
  return item.detail.toLocaleLowerCase().includes(query) ? 4 : null;
}
