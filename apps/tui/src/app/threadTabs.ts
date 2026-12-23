/**
 * The open conversations and how they share one row, ported from
 * `packages/tui/src/context/session-tabs-model.ts` of anomalyco/opencode (MIT). See NOTICE.
 */
import { ThreadId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

export interface ThreadTabs {
  readonly open: readonly ThreadId[];
  /** Most recently closed last, with the place each one had. */
  readonly closed: readonly { readonly id: ThreadId; readonly index: number }[];
}

export const NO_TABS: ThreadTabs = { open: [], closed: [] };
const CLOSED_LIMIT = 25;

/** Returns the same object when the tab is already open, so callers can skip saving. */
export function openTab(tabs: ThreadTabs, id: ThreadId): ThreadTabs {
  if (tabs.open.includes(id)) return tabs;
  return { open: [...tabs.open, id], closed: tabs.closed.filter((entry) => entry.id !== id) };
}

/** `next` is the tab that takes its place on screen: the one after it, or else before it. */
export function closeTab(tabs: ThreadTabs, id: ThreadId) {
  const index = tabs.open.indexOf(id);
  if (index === -1) return { tabs, next: undefined };
  return {
    tabs: {
      open: tabs.open.filter((item) => item !== id),
      closed: [...tabs.closed.filter((entry) => entry.id !== id), { id, index }].slice(
        -CLOSED_LIMIT,
      ),
    },
    next: tabs.open[index + 1] ?? tabs.open[index - 1],
  };
}

/** Puts the last closed tab back where it was. `exists` skips conversations deleted since. */
export function reopenTab(tabs: ThreadTabs, exists: (id: ThreadId) => boolean) {
  const closed = [...tabs.closed];
  for (let entry = closed.pop(); entry; entry = closed.pop()) {
    if (tabs.open.includes(entry.id) || !exists(entry.id)) continue;
    return { tabs: { open: tabs.open.toSpliced(entry.index, 0, entry.id), closed }, id: entry.id };
  }
  return { tabs: { open: tabs.open, closed }, id: undefined };
}

export function moveTab(tabs: ThreadTabs, id: ThreadId, index: number): ThreadTabs {
  const from = tabs.open.indexOf(id);
  const to = Math.max(0, Math.min(tabs.open.length - 1, index));
  if (from === -1 || from === to) return tabs;
  return { ...tabs, open: tabs.open.toSpliced(from, 1).toSpliced(to, 0, id) };
}

/** From a screen without a tab, forward starts at the first one and back at the last. */
export function cycleTab(open: readonly ThreadId[], active: ThreadId | null, direction: 1 | -1) {
  if (open.length === 0) return undefined;
  const index = active === null ? -1 : open.indexOf(active);
  if (index === -1) return direction === 1 ? open[0] : open.at(-1);
  return open[(index + direction + open.length) % open.length];
}

const SavedTabs = Schema.fromJsonString(Schema.Array(ThreadId));
const decodeTabs = Schema.decodeUnknownOption(SavedTabs);
export const parseTabs = (saved: string | undefined): ThreadTabs => {
  const open = decodeTabs(saved);
  return open._tag === "Some" ? { ...NO_TABS, open: [...new Set(open.value)] } : NO_TABS;
};

export const TAB_WIDTH = 22;
const TAB_MAX_WIDTH = 38;
const TAB_MIN_WIDTH = 8;
/** An arrow, the count, and a gap: "‹12 " and " 12›". */
export const tabOverflowWidth = (count: number) => (count > 0 ? String(count).length + 2 : 0);

export interface TabLayout {
  /** Index of the first tab on screen. */
  readonly start: number;
  readonly widths: readonly number[];
  /** Tabs hidden on each side. */
  readonly before: number;
  readonly after: number;
}

/** Fits the tabs in `available` columns, keeping the active one readable and on screen. */
export function layoutTabs(
  count: number,
  active: number,
  available: number,
  previousStart = 0,
): TabLayout {
  if (count === 0) return { start: 0, widths: [], before: 0, after: 0 };
  const fit = (width: number) =>
    Math.min(
      count,
      Math.max(
        1,
        active === -1
          ? Math.floor(width / TAB_MIN_WIDTH)
          : 1 + Math.floor((width - TAB_WIDTH) / TAB_MIN_WIDTH),
      ),
    );
  let shown = fit(available);
  let start = previousStart;
  // The markers take room, which can hide one more tab and so widen a marker.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    start = Math.max(0, Math.min(start, count - shown));
    if (active !== -1) start = Math.max(active - shown + 1, Math.min(start, active));
    const next = fit(available - tabOverflowWidth(start) - tabOverflowWidth(count - start - shown));
    if (next >= shown) break;
    shown = next;
  }
  const before = start;
  const after = count - start - shown;
  const room = Math.max(1, available - tabOverflowWidth(before) - tabOverflowWidth(after));
  const place = active - start;
  if (room >= TAB_WIDTH * shown || active === -1) {
    const total = Math.min(room, TAB_MAX_WIDTH * shown);
    const width = Math.floor(total / shown);
    const extra = total - width * shown;
    return {
      start,
      widths: Array.from({ length: shown }, (_, index) => width + Number(index < extra)),
      before,
      after,
    };
  }
  const others =
    shown === 1
      ? 0
      : Math.min(TAB_WIDTH, Math.max(TAB_MIN_WIDTH, Math.floor((room - TAB_WIDTH) / (shown - 1))));
  return {
    start,
    widths: Array.from({ length: shown }, (_, index) =>
      index === place ? Math.max(1, room - others * (shown - 1)) : others,
    ),
    before,
    after,
  };
}
