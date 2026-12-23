import { RegistryContext, useAtomValue } from "@effect/atom-react";
import type { BoxRenderable, MouseEvent } from "@opentui/core";
import type { EditorId, ProjectId, ProjectScript, ThreadId } from "@t3tools/contracts";
import { resolveProjectScripts } from "@t3tools/shared/projectScripts";
import { Atom } from "effect/reactivity";
import * as NodeProcess from "node:process";
import { useContext, useState, type ReactNode, type RefObject } from "react";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import {
  actionTerminalId,
  editorLabel,
  preferredEditor,
} from "../../features/chat/workspaceActions.ts";
import { inlineTerminalText } from "../../ui/textLayout.ts";
import { NavigationContextMenu } from "../ThreadContextMenu.tsx";
import { t } from "../../ui/language.ts";

const NO_EDITORS: Atom.Atom<readonly EditorId[]> = Atom.make([]);
const NO_SETTINGS = Atom.make(null);

type Menu = "open" | "run";

export interface WorkspaceMenu {
  readonly canOpen: boolean;
  /** What a click on "Open in" uses. */
  readonly editor: string | null;
  readonly scripts: readonly ProjectScript[];
  readonly openIn: () => void;
  /** Lists the choices, at the click or else in the middle of the screen. */
  readonly show: (menu: Menu, event?: MouseEvent) => void;
  readonly element: ReactNode;
}

/** Opening a thread's folder in an app, and running the project's actions. */
export function useWorkspaceMenu({
  client,
  threadId,
  project,
  worktreePath,
  screen,
  width,
  height,
  onHint,
  onStarted,
}: {
  readonly client: TuiClient;
  readonly threadId: ThreadId;
  readonly project:
    | {
        readonly id: ProjectId;
        readonly workspaceRoot: string;
        readonly scripts: readonly ProjectScript[];
      }
    | undefined;
  readonly worktreePath: string | null;
  /** The box the menu is placed in, which other things may push down. */
  readonly screen: RefObject<BoxRenderable | null>;
  readonly width: number;
  readonly height: number;
  readonly onHint: (hint: string) => void;
  readonly onStarted: (terminalId: string) => void;
}): WorkspaceMenu {
  const registry = useContext(RegistryContext);
  const { workspace, session } = client;
  const editors = useAtomValue(workspace?.editors ?? NO_EDITORS);
  const settings = useAtomValue(workspace?.settings ?? NO_SETTINGS);
  const [saved, setSaved] = useState(() => session?.preference("openIn"));
  const [menu, setMenu] = useState<{
    readonly kind: Menu;
    readonly x: number;
    readonly y: number;
  } | null>(null);
  const cwd = worktreePath ?? project?.workspaceRoot ?? null;
  const editor = preferredEditor(editors, saved);
  const scripts =
    workspace && project
      ? settings
        ? resolveProjectScripts(settings, project)
        : project.scripts
      : [];
  const label = (id: EditorId) => editorLabel(id, NodeProcess.platform);
  const failed = (failure: unknown, fallback: string) =>
    onHint(failure instanceof Error && failure.message ? failure.message : fallback);
  const openIn = (chosen: EditorId | null) => {
    if (!workspace || !chosen || !cwd) return;
    workspace.openIn(registry, { cwd, editor: chosen }).then(
      () => onHint(t`Opened in ${label(chosen)}.`),
      (failure: unknown) => failed(failure, t`Could not open ${label(chosen)}.`),
    );
  };
  const run = (script: ProjectScript | undefined) => {
    if (!workspace || !script || !project) return;
    const terminalId = actionTerminalId(script.name);
    workspace
      .runScript(registry, {
        threadId,
        terminalId,
        projectRoot: project.workspaceRoot,
        worktreePath,
        script,
      })
      .then(
        () => onStarted(terminalId),
        (failure: unknown) => failed(failure, t`Could not run ${script.name}.`),
      );
  };
  const actions =
    menu?.kind === "open"
      ? editors.map((id) => ({ action: id as string, label: label(id) }))
      : scripts.map(({ id, name }) => ({ action: id, label: inlineTerminalText(name) }));
  return {
    canOpen: editors.length > 0 && cwd !== null,
    editor: editor && label(editor),
    scripts,
    openIn: () => openIn(editor),
    show: (kind, event) => {
      if (kind === "open" ? editors.length === 0 || !cwd : scripts.length === 0) {
        onHint(
          kind === "run"
            ? t("This project has no actions yet. Add them in T3 Code.")
            : t("Folders open only when the server is on this computer."),
        );
        return;
      }
      const count = kind === "open" ? editors.length : scripts.length;
      setMenu({
        kind,
        x: event ? event.x - (screen.current?.screenX ?? 0) : Math.floor(width / 2) - 10,
        y: event
          ? event.y - (screen.current?.screenY ?? 0) + 1
          : Math.max(0, Math.floor((height - count - 2) / 2)),
      });
    },
    element:
      menu && actions.length > 0 ? (
        <NavigationContextMenu
          id={`workspace-${menu.kind}`}
          x={menu.x}
          y={menu.y}
          width={width}
          height={height}
          actions={actions}
          onClose={() => setMenu(null)}
          onChoose={(action) => {
            setMenu(null);
            if (menu.kind === "run") {
              run(scripts.find((script) => script.id === action));
              return;
            }
            const chosen = editors.find((id) => id === action) ?? null;
            if (chosen) {
              setSaved(chosen);
              session?.savePreference("openIn", chosen);
            }
            openIn(chosen);
          }}
        />
      ) : null,
  };
}
