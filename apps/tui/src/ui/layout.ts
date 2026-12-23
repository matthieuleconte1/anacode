/** Named widths every screen lays out against, so a breakpoint means one thing everywhere. */
export const BREAKPOINTS = { medium: 60, wide: 104, ultra: 170 } as const;
/** Below this the shell shows a message instead of a broken layout. */
export const MINIMUM_SIZE = { width: 30, height: 8 } as const;

export type SizeClass = "narrow" | "medium" | "wide" | "ultra";

export function sizeClass(width: number): SizeClass {
  if (width >= BREAKPOINTS.ultra) return "ultra";
  if (width >= BREAKPOINTS.wide) return "wide";
  return width >= BREAKPOINTS.medium ? "medium" : "narrow";
}

export function calculateShellLayout(width: number, height: number) {
  const availableWidth = Math.max(1, Math.floor(width) - 2);
  const size = sizeClass(width);
  const split = width >= BREAKPOINTS.wide && height >= 18;
  const sidebarWidth = !split
    ? 0
    : size === "ultra"
      ? 44
      : Math.min(38, Math.max(34, Math.floor(width / 3.5)));
  const mainWidth = availableWidth - (split ? sidebarWidth + 1 : 0);
  // Short terminals give up the row under the header before they give up content.
  const headerGap = height >= 30 ? 1 : 0;
  const bodyHeight = Math.max(3, Math.floor(height) - 3 - headerGap);
  return {
    size,
    split,
    headerGap,
    tooSmall: width < MINIMUM_SIZE.width || height < MINIMUM_SIZE.height,
    sidebarWidth,
    mainWidth,
    bodyHeight,
    contentWidth: Math.max(1, mainWidth - 4),
    contentHeight: Math.max(1, bodyHeight - 2),
  };
}

/**
 * Widths for a row of controls. Equal cells read best, so they are used whenever every label fits.
 * Otherwise each control gets its own width, and only the longest labels give up space.
 */
export function fitControlWidths(labelWidths: readonly number[], available: number) {
  const count = Math.max(1, labelWidths.length);
  const cell = Math.max(1, Math.floor(available / count));
  if (labelWidths.every((width) => width + 1 <= cell)) return labelWidths.map(() => cell);
  const widths = labelWidths.map((width) => width + 1);
  let excess = widths.reduce((sum, width) => sum + width, 0) - available;
  while (excess > 0) {
    const longest = widths.indexOf(Math.max(...widths));
    if (widths[longest]! <= 1) break;
    widths[longest]! -= 1;
    excess -= 1;
  }
  return widths;
}

/** Columns the message box spends around its text: the bar, two on each side, and the scrollbar. */
export const COMPOSER_INSET = 6;

/** The narrowest a control gets before it stops being readable. */
const INLINE_MINIMUM = 4;

/** Widths for a row of controls. The earlier ones matter most, so the last ones shrink first. */
export function fitInlineWidths(labelWidths: readonly number[], available: number, gap: number) {
  let room = available - gap * Math.max(0, labelWidths.length - 1);
  const minimum = Math.max(1, Math.min(INLINE_MINIMUM, Math.floor(room / labelWidths.length)));
  const least = (width: number) => Math.min(minimum, width);
  let reserved = labelWidths.reduce((sum, width) => sum + least(width), 0);
  return labelWidths.map((width) => {
    reserved -= least(width);
    const fitted = Math.max(1, Math.min(width, Math.max(least(width), room - reserved)));
    room -= fitted;
    return fitted;
  });
}

/** Longer lines are tiring to read, so wide terminals center a column of this width instead. */
const READING_COLUMNS = 100;

/** The screens built around one message box: the conversation, with room for its side panel. */
export function calculateSessionLayout(
  width: number,
  height: number,
  panel: {
    readonly width: number;
    /** Undefined until it is opened or closed by hand. */
    readonly wanted: boolean | undefined;
    readonly expanded: boolean;
  },
) {
  const beside = width > 120;
  const open = beside ? panel.wanted !== false : panel.wanted && width >= panel.width + 20;
  const docked = beside && open && panel.expanded;
  const paddingX = width >= 60 ? 2 : 0;
  const paddingBottom = height >= 24 ? 1 : 0;
  const contentWidth = Math.max(1, width - (docked ? panel.width : 0) - paddingX * 2);
  const room = contentWidth - (beside && open && !panel.expanded ? panel.width + 2 : 0);
  const columnWidth = Math.min(READING_COLUMNS, room);
  return {
    /** A card over the top corner, the whole height of the screen, or not there at all. */
    panel: open ? (panel.expanded ? ("full" as const) : ("card" as const)) : null,
    docked,
    /** The transcript and the message box share one column: mid-screen, or as near as a card allows. */
    columnWidth,
    columnLeft: Math.min(Math.floor((contentWidth - columnWidth) / 2), room - columnWidth),
    paddingX,
    paddingBottom,
    contentWidth,
    contentHeight: Math.max(1, height - paddingBottom),
  };
}

/** A centered box of the preferred size that can never leave the area it opens in. */
export function clampBox(
  area: { readonly width: number; readonly height: number },
  preferred: { readonly width: number; readonly height: number },
) {
  // A sliver of what is behind reads as a rendering bug, so a near fit becomes a full fit.
  const width = area.width - preferred.width <= 6 ? area.width : preferred.width;
  const height = area.height - preferred.height <= 2 ? area.height : preferred.height;
  return {
    width,
    height,
    left: Math.floor((area.width - width) / 2),
    top: Math.floor((area.height - height) / 2),
  };
}

/** Rows above the composer, top to bottom. The composer's position never depends on them. */
export function conversationRows({
  height,
  composer,
  agents,
  request,
  hasNotice,
}: {
  readonly height: number;
  readonly composer: number;
  readonly agents: number;
  readonly request: number;
  readonly hasNotice: boolean;
}) {
  // One row above the status line is reserved for find, queue, and errors, so they never shift
  // anything. Tiny terminals and a docked request need the row more until a notice actually shows.
  const notice = hasNotice || (height >= 12 && request === 0) ? 1 : 0;
  return {
    notice,
    transcript: Math.max(1, height - 1 - composer - agents - request - notice),
  };
}

/** Rows the request panel takes: enough for every option plus some detail, within what is free. */
export function requestPanelHeight(
  height: number,
  composer: number,
  agents: number,
  wanted: number,
) {
  const free = height - 1 - composer - agents - (height >= 12 ? 1 : 0) - 1;
  return Math.max(4, Math.min(wanted + 2, Math.max(6, Math.floor(height * 0.6)), free));
}

export interface PanelLayoutOptions {
  readonly bordered?: boolean;
  readonly paddingX?: number;
  readonly width: number;
}

export interface PanelLayout {
  readonly borderColumns: number;
  readonly contentWidth: number;
  readonly paddingX: number;
}

function wholeNonNegative(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

export function calculatePanelLayout({
  bordered = true,
  paddingX = 1,
  width,
}: PanelLayoutOptions): PanelLayout {
  const safeWidth = wholeNonNegative(width);
  const borderColumns = bordered ? Math.min(2, safeWidth) : 0;
  const availableWidth = safeWidth - borderColumns;
  const safePadding = wholeNonNegative(paddingX);
  const resolvedPadding = Math.min(safePadding, Math.floor(availableWidth / 2));

  return {
    borderColumns,
    contentWidth: availableWidth - resolvedPadding * 2,
    paddingX: resolvedPadding,
  };
}
