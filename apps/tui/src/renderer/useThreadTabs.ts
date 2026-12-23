import type { ThreadId } from "@t3tools/contracts";
import { useEffect, useState } from "react";
import type { TuiThreadShell } from "../connection/models.ts";
import {
  closeTab,
  cycleTab,
  moveTab,
  openTab,
  parseTabs,
  reopenTab,
  type ThreadTabs,
} from "../app/threadTabs.ts";
import type { PreferenceField, TuiSessionState } from "../persistence/sessionState.ts";

/** Subagents and side chats show under the tab of the conversation they belong to. */
function tabOwner(threads: readonly TuiThreadShell[], id: ThreadId) {
  let thread = threads.find((item) => item.id === id);
  const seen = new Set<ThreadId>();
  while (thread && !seen.has(thread.id)) {
    seen.add(thread.id);
    const { lineage } = thread;
    const parentId =
      lineage?.relationshipToParent === "subagent" || lineage?.sideChat === true
        ? lineage.parentThreadId
        : null;
    const parent = parentId ? threads.find((item) => item.id === parentId) : undefined;
    if (!parent) return thread;
    thread = parent;
  }
  return thread;
}

/** The conversations open as tabs. Closing one only takes it off the bar; its agent keeps working. */
export function useThreadTabs({
  session,
  scope,
  threads,
  openThreadId,
  onOpen,
  onHome,
}: {
  readonly session: TuiSessionState | undefined;
  /** Each folder has its own set. */
  readonly scope: PreferenceField;
  readonly threads: readonly TuiThreadShell[];
  /** The conversation on screen, or null on home. */
  readonly openThreadId: ThreadId | null;
  readonly onOpen: (thread: TuiThreadShell) => void;
  readonly onHome: () => void;
}) {
  const [enabled, setEnabled] = useState(() => session?.preference("tabs") !== "off");
  const [tabs, setTabs] = useState<ThreadTabs>(() => parseTabs(session?.preference(scope)));
  const find = (id: ThreadId) =>
    threads.find((thread) => thread.id === id && thread.archivedAt === null);
  const open = tabs.open.flatMap((id) => find(id) ?? []);
  const owner = openThreadId === null ? undefined : tabOwner(threads, openThreadId);
  const activeId = owner?.id ?? null;
  const change = (next: ThreadTabs) => {
    if (next === tabs) return;
    setTabs(next);
    session?.savePreference(scope, JSON.stringify(next.open.filter((id) => find(id))));
  };
  const listed = owner?.archivedAt === null ? owner.id : null;
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- A conversation opens from many places (lists, links, notifications, the command line), and each one becomes a tab.
    if (listed) change(openTab(tabs, listed));
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- Closing a tab must not add it back, so only arriving somewhere counts.
  }, [listed]);
  const show = (id: ThreadId | undefined) => {
    const thread = id === undefined ? undefined : find(id);
    if (thread) onOpen(thread);
  };
  const ids = open.map((thread) => thread.id);
  return {
    enabled,
    open,
    activeId,
    toggle: () => {
      session?.savePreference("tabs", enabled ? "off" : "on");
      setEnabled(!enabled);
    },
    show,
    step: (direction: 1 | -1) => show(cycleTab(ids, activeId, direction)),
    move: (id: ThreadId, index: number) => {
      const target = ids[index];
      if (target) change(moveTab(tabs, id, tabs.open.indexOf(target)));
    },
    close: (id: ThreadId) => {
      const result = closeTab({ ...tabs, open: ids }, id);
      change(result.tabs);
      if (id !== activeId) return;
      if (result.next) show(result.next);
      else onHome();
    },
    canReopen: tabs.closed.length > 0,
    reopen: () => {
      const result = reopenTab(tabs, (id) => find(id) !== undefined);
      change(result.tabs);
      show(result.id);
    },
  };
}
