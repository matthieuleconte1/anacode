import { useAtomValue } from "@effect/atom-react";
import type { MouseEvent } from "@opentui/core";
import type { VcsStatusResult } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useState, type ReactNode } from "react";
import type { TuiWorkspace } from "../../connection/clientRuntime.ts";
import {
  gitNextStep,
  shortCount,
  workspaceChanges,
  type DiffStart,
} from "../../features/chat/workspaceActions.ts";
import { useThemeColor, useUi } from "../../ui/context.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { inlineTerminalText, truncateEnd } from "../../ui/textLayout.ts";
import type { WorkspaceMenu } from "./useWorkspaceMenu.tsx";
import { t } from "../../ui/language.ts";

const NO_STATUS: Atom.Atom<VcsStatusResult | null> = Atom.make(null);
const LABEL_WIDTH = 9;

function Row({
  id,
  label,
  value,
  children,
  more,
  onPress,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly children?: ReactNode;
  /** The arrow at the end. A row with its own list opens it there. */
  readonly more?: "list" | "page";
  readonly onPress?: ((event: MouseEvent) => void) | undefined;
}) {
  const [hovered, setHovered] = useState(false);
  const { capabilities } = useUi();
  const hover = useThemeColor("hover");
  const arrow =
    more === "list" ? (capabilities.unicode ? "▾" : "v") : capabilities.unicode ? "›" : ">";
  return (
    <Stack
      id={`workspace-row-${id}`}
      height={1}
      flexDirection="row"
      flexShrink={0}
      {...(onPress && hovered && hover ? { backgroundColor: hover } : {})}
      {...(onPress
        ? {
            onMouseOver: () => setHovered(true),
            onMouseOut: () => setHovered(false),
            onMouseDown: (event: MouseEvent) => {
              if (event.button !== 0) return;
              event.preventDefault();
              event.stopPropagation();
              onPress(event);
            },
          }
        : {})}
    >
      <Text tone="muted" height={1} width={LABEL_WIDTH} flexShrink={0} selectable={false}>
        {label}
      </Text>
      <Text
        height={1}
        flexGrow={1}
        flexShrink={1}
        minWidth={0}
        wrapMode="none"
        truncate
        selectable={false}
      >
        {value}
      </Text>
      {children}
      {more ? (
        <Text tone="muted" height={1} flexShrink={0} selectable={false}>{` ${arrow}`}</Text>
      ) : null}
    </Stack>
  );
}

/** Where a thread works and what can be done there, like the details card in T3 Code. */
export function WorkspaceSection({
  workspace,
  cwd,
  branch,
  separate,
  menu,
  width,
  onOpenBranches,
  onOpenDiff,
  onOpenGit,
}: {
  readonly workspace: TuiWorkspace | undefined;
  readonly cwd: string | null;
  readonly branch: string | null;
  /** Whether the thread has a worktree of its own. */
  readonly separate: boolean;
  readonly menu: WorkspaceMenu;
  readonly width: number;
  readonly onOpenBranches: () => void;
  readonly onOpenDiff: (start: DiffStart) => void;
  readonly onOpenGit: () => void;
}) {
  const { capabilities } = useUi();
  const status = useAtomValue(cwd && workspace ? workspace.status(cwd) : NO_STATUS);
  const repository = status?.isRepo ? status : null;
  const current = repository?.refName ?? branch;
  const changes = repository && workspaceChanges(repository);
  const changed = changes && (changes.insertions > 0 || changes.deletions > 0);
  const [script] = menu.scripts;
  return (
    <Stack id="workspace-section" flexDirection="column" flexShrink={0}>
      <Row
        id="folder"
        label={t("Folder")}
        value={separate ? t("Separate worktree") : t("Local checkout")}
      />
      {menu.canOpen ? (
        <Row
          id="open"
          label={t("Open in")}
          value={menu.editor ?? ""}
          more="list"
          onPress={(event) => {
            // The end of the row holds the arrow, everything before it opens straight away.
            const right = (event.currentTarget?.screenX ?? 0) + (event.currentTarget?.width ?? 0);
            if (event.x >= right - 3) menu.show("open", event);
            else menu.openIn();
          }}
        />
      ) : null}
      {workspace ? (
        <Row
          id="actions"
          label={t("Actions")}
          value={
            script
              ? menu.scripts.length > 1
                ? t`${menu.scripts.length} to run`
                : inlineTerminalText(script.name)
              : t("None yet")
          }
          {...(script ? { more: "list" as const } : {})}
          onPress={(event) => menu.show("run", event)}
        />
      ) : null}
      {current ? (
        <Row
          id="branch"
          label={t("Branch")}
          value={truncateEnd(
            inlineTerminalText(current),
            width - LABEL_WIDTH - 2,
            capabilities.unicode,
          )}
          more="list"
          onPress={onOpenBranches}
        />
      ) : null}
      {changes ? (
        <Row
          id="changes"
          label={t("Changes")}
          value={changed ? inlineTerminalText(changes.against) : t("None")}
          {...(changed ? { more: "page" as const, onPress: () => onOpenDiff(changes.view) } : {})}
        >
          {changed ? (
            <>
              <Text tone="diffAdded" height={1} flexShrink={0} selectable={false}>
                {` +${shortCount(changes.insertions)}`}
              </Text>
              <Text tone="diffRemoved" height={1} flexShrink={0} selectable={false}>
                {` -${shortCount(changes.deletions)}`}
              </Text>
            </>
          ) : null}
        </Row>
      ) : null}
      {repository ? (
        <Row
          id="git"
          label={t("Git")}
          value={gitNextStep(repository)}
          more="page"
          onPress={onOpenGit}
        />
      ) : null}
    </Stack>
  );
}
