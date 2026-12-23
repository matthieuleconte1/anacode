/** @jsxImportSource react */
import { useMemo, useState, type ReactNode } from "react";
import {
  resolveThreadPullRequestBadge,
  visibleThreadPullRequests,
} from "@t3tools/client-runtime/thread-pull-requests";
import type { TuiThreadShell } from "../connection/models.ts";
import { Button } from "../ui/Button.tsx";
import { FormInput } from "../ui/FormField.tsx";
import { resolveGlyph } from "../ui/glyphs.tsx";
import { ListView } from "../ui/ListView.tsx";
import { Stack, Text } from "../ui/primitives.tsx";
import { EmptyState, ErrorState, LoadingState } from "../ui/StateMessage.tsx";
import { inlineTerminalText } from "../ui/textLayout.ts";
import type { ThemeToken } from "../ui/theme.ts";
import { useUi } from "../ui/context.tsx";
import { RowSurface, useRowSelection } from "../ui/SelectionRow.tsx";
import { TurnTiming } from "../ui/TurnTiming.tsx";
import {
  shelfPaneHeights,
  shelfRowHeight,
  shelfRowRecedes,
  type ShelfRow,
  type ShelfStatus,
  type ShelfThreadRow,
} from "./threadShelves.ts";
import { t } from "../ui/language.ts";

const STATUS_STYLES: {
  readonly [Status in ShelfStatus]: { readonly label: string; readonly tone: ThemeToken };
} = {
  approval: { label: "Approval", tone: "warning" },
  input: { label: "Your turn", tone: "accent" },
  working: { label: "Working", tone: "accent" },
  waiting: { label: "Waiting", tone: "muted" },
  limited: { label: "Limited", tone: "warning" },
  failed: { label: "Failed", tone: "danger" },
  woke: { label: "Woke", tone: "warning" },
  done: { label: "Done", tone: "success" },
  none: { label: "", tone: "muted" },
};

const SHELF_TITLES = { working: "Working", snoozed: "Snoozed", settled: "Settled" } as const;

/** Keeps both ends of a branch, because the distinguishing part is often the tail. */
export function middleTruncate(text: string, width: number) {
  if (text.length <= width) return text;
  if (width < 5) return text.slice(0, Math.max(0, width));
  const tail = Math.floor((width - 1) / 2);
  return `${text.slice(0, width - 1 - tail)}…${text.slice(text.length - tail)}`;
}

function PullRequestBadge({ thread }: { readonly thread: TuiThreadShell }) {
  const { capabilities } = useUi();
  const badge = resolveThreadPullRequestBadge(thread.pullRequests);
  if (!badge) return null;
  const number = visibleThreadPullRequests(thread.pullRequests)[0]?.number;
  const tone: ThemeToken =
    badge.state === "merged"
      ? "accent"
      : badge.state === "closed"
        ? "danger"
        : badge.state === "draft"
          ? "muted"
          : "success";
  return (
    <Text height={1} flexShrink={0} tone={tone} wrapMode="none">
      {badge.kind === "stack"
        ? ` ${resolveGlyph("stack", capabilities.unicode)}${badge.layers}`
        : ` #${number ?? ""}${badge.others > 0 ? ` +${badge.others}` : ""}`}
    </Text>
  );
}

function RowStatus({ row }: { readonly row: ShelfThreadRow }) {
  const { thread, status } = row;
  if (status === "none")
    return (
      <Text height={1} flexShrink={0} tone="muted" wrapMode="none">
        {row.time ? ` ${row.time}` : ""}
      </Text>
    );
  const style = STATUS_STYLES[status];
  const label =
    status === "working" && thread.goal?.status === "active" ? t("Goal") : t(style.label);
  return (
    <Stack flexDirection="row" flexShrink={0} height={1}>
      <Text height={1} flexShrink={0} tone={style.tone} wrapMode="none">
        {` ${label}`}
      </Text>
      {status === "working" ? (
        <TurnTiming
          turn={thread.latestTurn}
          runningSince={thread.session?.updatedAt ?? null}
          compact
        />
      ) : null}
    </Stack>
  );
}

function Pin({ thread }: { readonly thread: TuiThreadShell }) {
  const { capabilities } = useUi();
  return thread.pinnedAt != null ? (
    <Text height={1} flexShrink={0} tone="accent" wrapMode="none">
      {`${resolveGlyph("pin", capabilities.unicode)} `}
    </Text>
  ) : null;
}

function titleTone(row: ShelfThreadRow): ThemeToken {
  return row.status === "failed" || !shelfRowRecedes(row) ? "text" : "muted";
}

interface RowProps {
  readonly row: ShelfThreadRow;
  readonly selected: boolean;
  /** Part of the multi-selection, which is separate from where the cursor sits. */
  readonly marked: boolean;
}

function RowTitle({ row, selected, marked }: RowProps) {
  const { capabilities } = useUi();
  const { marker } = useRowSelection(selected);
  return (
    <Stack height={1} flexDirection="row" flexGrow={1} flexShrink={1} minWidth={0}>
      <Text
        height={1}
        flexGrow={1}
        flexShrink={1}
        flexBasis={0}
        minWidth={0}
        wrapMode="none"
        truncate
        tone={titleTone(row)}
        strong={selected || row.unread}
        dim={Boolean(row.thread.titleRegeneration)}
      >
        {`${marker} ${marked ? `${resolveGlyph("connected", capabilities.unicode)} ` : ""}${inlineTerminalText(row.thread.title)}`}
      </Text>
    </Stack>
  );
}

/** Provider instances that have owned this thread, oldest first, as the GUI's icon stack reads. */
function providerStack(thread: TuiThreadShell) {
  const current = thread.modelSelection.instanceId;
  const previous = (thread.providerInstanceHistory ?? []).filter((id) => id !== current);
  return [...previous.slice(-2), current].join(" › ");
}

function Card({
  row,
  project,
  width,
  selected,
  marked,
}: RowProps & {
  readonly project: string;
  readonly width: number;
}) {
  const { capabilities } = useUi();
  const { thread } = row;
  const provider = providerStack(thread);
  return (
    <>
      <Stack height={1} flexDirection="row" width="100%" paddingLeft={2}>
        <Pin thread={thread} />
        <Text
          height={1}
          flexGrow={1}
          flexShrink={1}
          flexBasis={0}
          minWidth={0}
          tone="muted"
          wrapMode="none"
          truncate
        >
          {inlineTerminalText(project)}
        </Text>
        <RowStatus row={row} />
      </Stack>
      <RowTitle row={row} selected={selected} marked={marked} />
      <Stack height={1} flexDirection="row" width="100%" paddingLeft={2}>
        <Text
          height={1}
          flexGrow={1}
          flexShrink={1}
          flexBasis={0}
          minWidth={0}
          tone="muted"
          dim
          wrapMode="none"
          truncate
        >
          {`${thread.worktreePath ? `${resolveGlyph("worktree", capabilities.unicode)} ` : ""}${
            thread.branch
              ? middleTruncate(
                  inlineTerminalText(thread.branch),
                  Math.max(
                    8,
                    // Indent, the gap before the provider, and whatever else shares the line.
                    width -
                      provider.length -
                      3 -
                      (thread.worktreePath ? 2 : 0) -
                      (visibleThreadPullRequests(thread.pullRequests).length > 0 ? 8 : 0),
                  ),
                )
              : ""
          }`}
        </Text>
        <PullRequestBadge thread={thread} />
        <Text height={1} flexShrink={0} tone="muted" dim wrapMode="none">
          {` ${inlineTerminalText(provider)}`}
        </Text>
      </Stack>
    </>
  );
}

function Slim({ row, selected, marked }: RowProps) {
  return (
    <Stack height={1} flexDirection="row" width="100%">
      <RowTitle row={row} selected={selected} marked={marked} />
      <Pin thread={row.thread} />
      <PullRequestBadge thread={row.thread} />
      {row.status === "woke" ? (
        <RowStatus row={row} />
      ) : (
        <Text height={1} flexShrink={0} tone="muted" wrapMode="none">
          {row.time ? ` ${row.time}` : ""}
        </Text>
      )}
    </Stack>
  );
}

function SearchResult({
  row,
  project,
  selected,
  marked,
}: RowProps & {
  readonly project: string;
}) {
  return (
    <>
      <Slim row={row} selected={selected} marked={marked} />
      <Text height={1} tone="muted" dim wrapMode="none" truncate>
        {inlineTerminalText(row.excerpt ?? project)}
      </Text>
    </>
  );
}

export interface ShelfSidebarProps {
  readonly rows: readonly ShelfRow[];
  readonly cursor: number;
  readonly marked: ReadonlySet<TuiThreadShell["id"]>;
  readonly height: number;
  readonly width: number;
  readonly hasProjects: boolean;
  readonly loaded: boolean;
  readonly error: boolean;
  readonly filter: string | undefined;
  readonly filtering: boolean;
  /** The project the list is narrowed to, or null for all of them. */
  readonly scopeTitle: string | null;
  readonly focused: boolean;
  readonly projectTitle: (thread: TuiThreadShell) => string;
  readonly onFilterChange?: ((filter: string) => void) | undefined;
  readonly onSearch?: (() => void) | undefined;
  readonly onChooseScope?: (() => void) | undefined;
  readonly onNewThread?: (() => void) | undefined;
  readonly onActivate?:
    | ((row: ShelfRow, modifiers: { readonly shift: boolean; readonly ctrl: boolean }) => void)
    | undefined;
  readonly onThreadContextMenu?:
    | ((thread: TuiThreadShell, position: { x: number; y: number }) => void)
    | undefined;
}

/** The GUI sidebar in a terminal: search and scope on top, then one list across projects. */
export function ShelfSidebar(props: ShelfSidebarProps) {
  const { capabilities } = useUi();
  const { rows, cursor, scopeTitle, filter, filtering } = props;
  const searching = filtering || filter !== undefined;
  // The dropdown lives in the header, so the list below holds only what follows it.
  const atScope = rows[cursor]?.kind === "project-scope";
  const scopeRows = rows[0]?.kind === "project-scope" ? 1 : 0;
  const listed = useMemo(() => rows.slice(scopeRows), [rows, scopeRows]);
  const listCursor = cursor - scopeRows;
  const empty: ReactNode = props.error ? (
    <ErrorState title={t("Connection unavailable. R retries.")} />
  ) : !props.loaded ? (
    <LoadingState title={t("Loading your workspace...")} />
  ) : searching && filter ? (
    <EmptyState title={t("Nothing matches the search.")} description={t("Esc clears it.")} />
  ) : !props.hasProjects ? (
    <EmptyState title={t("No projects yet.")} description={t("Press P to add one.")} />
  ) : scopeTitle ? (
    <EmptyState
      title={t`No threads in ${scopeTitle} yet.`}
      description={t("Press N to start one.")}
    />
  ) : (
    <EmptyState title={t("No threads yet.")} description={t("Press N to start one.")} />
  );
  const renderRow = (row: ShelfRow, selected: boolean) => {
    const surface = { selected, active: props.focused, width: "100%" as const };
    const marker = selected && !capabilities.color ? ">" : " ";
    if (row.kind === "project-scope") return null;
    if (row.kind === "shelf") {
      const glyph = resolveGlyph(row.expanded ? "expanded" : "collapsed", capabilities.unicode);
      return (
        <RowSurface {...surface} height={1}>
          <Text height={1} wrapMode="none" truncate tone="accent" strong>
            {`${marker} ${glyph} ${SHELF_TITLES[row.shelf]}${row.expanded ? "" : ` (${row.count})`}`}
          </Text>
        </RowSurface>
      );
    }
    if (row.kind === "more")
      return (
        <RowSurface {...surface} height={1}>
          <Text height={1} wrapMode="none" truncate tone="muted">
            {t`${marker}   Show ${row.count} more`}
          </Text>
        </RowSurface>
      );
    const project = props.projectTitle(row.thread);
    const marked = props.marked.has(row.id);
    return (
      <>
        <RowSurface {...surface} flexDirection="column">
          {row.variant === "card" ? (
            <Card
              row={row}
              project={project}
              width={props.width}
              selected={selected}
              marked={marked}
            />
          ) : row.variant === "search" ? (
            <SearchResult row={row} project={project} selected={selected} marked={marked} />
          ) : (
            <Slim row={row} selected={selected} marked={marked} />
          )}
        </RowSurface>
        {/* Cards are several lines each, so without this they read as one block of text. */}
        {row.variant === "card" ? (
          <Text height={1} flexShrink={0} tone="borderSubtle" wrapMode="none">
            {capabilities.color ? "" : "-".repeat(Math.max(0, props.width))}
          </Text>
        ) : null}
      </>
    );
  };
  const listHeight = Math.max(1, props.height - 1);
  // Pinned and returned threads scroll on their own above the shelves, so a long inbox can never
  // push Working or Settled off screen.
  const firstShelf = listed.findIndex((row) => row.kind === "shelf");
  const split = firstShelf > 0 ? firstShelf : 0;
  const inbox = useMemo(() => listed.slice(0, split), [listed, split]);
  const dock = useMemo(() => listed.slice(split), [listed, split]);
  const need = (part: readonly ShelfRow[]) =>
    part.reduce((sum, row) => sum + shelfRowHeight(row), 0);
  const dockNeed = need(dock);
  // While everything fits, the shelves still get a pane of their own, sized to their rows, so
  // they sit at the bottom the same way whether or not the inbox scrolls.
  const panes =
    split > 0
      ? (shelfPaneHeights(need(inbox), dockNeed, listHeight) ?? {
          inbox: Math.max(1, listHeight - dockNeed),
          dock: Math.min(dockNeed, listHeight),
        })
      : null;
  // The pane without the cursor holds where it was scrolled, so moving between them never jumps.
  const [held, setHeld] = useState({ inbox: 0, dock: 0 });
  const anchors =
    listCursor < 0
      ? held
      : listCursor >= split
        ? { ...held, dock: listCursor - split }
        : { ...held, inbox: listCursor };
  if (anchors.inbox !== held.inbox || anchors.dock !== held.dock) setHeld(anchors);
  const inboxAnchor = Math.min(anchors.inbox, Math.max(0, inbox.length - 1));
  const dockAnchor = Math.min(anchors.dock, Math.max(0, dock.length - 1));
  const pane = (items: readonly ShelfRow[], offset: number, height: number, anchor: number) => (
    <ListView<ShelfRow>
      items={items}
      selected={listCursor - offset}
      scrollAnchor={anchor}
      height={height}
      rowHeight={shelfRowHeight}
      pushDown={(row) => row.kind === "shelf"}
      itemKey={(row) => row.id}
      itemId={(row) => `navigation-${row.id}`}
      empty={empty}
      {...(props.onActivate
        ? { onActivate: (row, _index, modifiers) => props.onActivate?.(row, modifiers) }
        : {})}
      onContextMenu={(row, position) => {
        if (row.kind === "thread") props.onThreadContextMenu?.(row.thread, position);
      }}
      renderItem={(row, index) => renderRow(row, index + offset === listCursor)}
    />
  );
  const scopeLabel = `${scopeTitle ? inlineTerminalText(scopeTitle) : t("All projects")} ${resolveGlyph("expanded", capabilities.unicode)}`;
  return (
    <Stack flexDirection="column" height="100%">
      <Stack height={1} flexShrink={0} flexDirection="row" gap={1}>
        {searching ? (
          <>
            <Text height={1} flexShrink={0} tone="accent">
              {"/"}
            </Text>
            <FormInput
              id="sidebar-filter"
              value={filter ?? ""}
              placeholder={t("Search threads...")}
              focused={filtering}
              onInput={(value) => props.onFilterChange?.(value)}
            />
          </>
        ) : (
          <>
            <Button
              id="sidebar-search"
              label="[/]"
              tone="accent"
              {...(props.onSearch ? { onPress: props.onSearch } : {})}
            />
            {props.hasProjects ? (
              <Button
                id="sidebar-scope"
                label={
                  capabilities.color
                    ? ` ${scopeLabel}`
                    : `${atScope && props.focused ? ">" : ""}[${scopeLabel}]`
                }
                focused={atScope && props.focused}
                flexGrow={1}
                flexShrink={1}
                minWidth={0}
                tone={scopeTitle ? "accent" : "muted"}
                {...(props.onChooseScope ? { onPress: props.onChooseScope } : {})}
              />
            ) : (
              <Stack flexGrow={1} />
            )}
            {props.hasProjects ? (
              <Button
                id="sidebar-new-thread"
                label="[+]"
                tone="accent"
                {...(props.onNewThread ? { onPress: props.onNewThread } : {})}
              />
            ) : null}
          </>
        )}
      </Stack>
      {panes ? (
        <>
          {/* The shelves claim their rows first, so if the sidebar is ever shorter than its
              height says, the inbox gives up rows instead of Working and Settled. */}
          <Stack flexGrow={1} flexShrink={1} minHeight={0} flexDirection="column">
            {pane(inbox, 0, panes.inbox, inboxAnchor)}
          </Stack>
          <Stack height={panes.dock} flexShrink={0} flexDirection="column">
            {pane(dock, split, panes.dock, dockAnchor)}
          </Stack>
        </>
      ) : (
        pane(listed, 0, listHeight, listCursor)
      )}
    </Stack>
  );
}
