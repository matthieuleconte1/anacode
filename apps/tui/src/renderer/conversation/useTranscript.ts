import type { MessageId, ThreadId } from "@t3tools/contracts";
import { useCallback, useContext, useEffect, useMemo } from "react";
import { RegistryContext } from "@effect/atom-react";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import type { TuiThread } from "../../connection/models.ts";
import { projectRecordedThreadTimeline } from "../../features/chat/timeline.ts";
import {
  conversationLines,
  type ConversationContext,
  type ConversationLine,
} from "../../ui/conversationLines.ts";
import { textMatches } from "../../ui/textSearch.ts";
import type { TranscriptImage } from "../../features/chat/transcriptImages.ts";
import { useTranscriptImages } from "./useTranscriptImages.ts";
import { useToolDetails, wantedToolDetails } from "./useToolDetails.ts";
import { useUi } from "../../ui/context.tsx";
import { useCatchUp } from "../../ui/ThreadActivityIndicator.tsx";

/**
 * Where the reader is. Null follows the live edge. Otherwise it names a rendered line by identity, so
 * streamed output and older pages never move what is on screen. `width` and `of` let a resize find
 * the same place after the message rewraps.
 */
export interface TranscriptAnchor {
  readonly id: string;
  readonly line: number;
  readonly width?: number;
  readonly of?: number;
  /** Rows around the line, closest first, `before` it and after. A row can fold into another one. */
  readonly before?: readonly string[];
  readonly after?: readonly string[];
  /** Set by opening a block while following live output, so closing it follows again. */
  readonly peek?: boolean;
}

/** How many rows on each side can find the reader's place again. */
const NEIGHBORS = 6;
const PAGE_GLIDE_MS = 170;

function neighbors(lines: readonly ConversationLine[], index: number, step: 1 | -1) {
  const ids = new Set<string>();
  const own = lines[index]?.id;
  for (let at = index + step; lines[at] && ids.size < NEIGHBORS; at += step)
    if (lines[at]!.id !== own) ids.add(lines[at]!.id);
  return [...ids];
}

export interface TranscriptSearch {
  readonly query: string;
  readonly index: number;
}

const lineCount = (lines: readonly ConversationLine[], id: string) => {
  let total = 0;
  for (const line of lines) if (line.id === id) total += 1;
  return total;
};

/** Finds the index of the anchored line, scaling its position when the width changed. */
export function resolveAnchorIndex(
  lines: readonly ConversationLine[],
  anchor: TranscriptAnchor,
  width: number,
) {
  const line =
    anchor.width !== undefined && anchor.of && anchor.width !== width
      ? Math.floor((anchor.line / anchor.of) * lineCount(lines, anchor.id))
      : anchor.line;
  const exact = lines.findIndex((entry) => entry.id === anchor.id && entry.line >= line);
  if (exact >= 0) return exact;
  const own = lines.findIndex((entry) => entry.id === anchor.id);
  if (own >= 0) return own;
  // The row was folded, merged, or removed. Its neighbors are still about where the reader was.
  for (let distance = 0; distance < NEIGHBORS; distance += 1) {
    const { before, after } = anchor;
    const above = lines.findLastIndex((entry) => entry.id === before?.[distance]);
    if (above >= 0) return above;
    const below = lines.findIndex((entry) => entry.id === after?.[distance]);
    if (below >= 0) return below;
  }
  return -1;
}

/** Line indexes where each user prompt starts. Only user messages render highlighted lines. */
export function promptStarts(lines: readonly ConversationLine[]) {
  const starts: number[] = [];
  for (const [index, line] of lines.entries()) {
    if (line.highlight && line.line === 0) starts.push(index);
  }
  return starts;
}

export function useTranscript({
  client,
  threadId,
  thread,
  page,
  width,
  count,
  expanded,
  expandedToolGroups,
  renderMarkdown,
  unicode,
  search,
  anchor,
  setAnchor,
  cwd,
  compact,
  plain,
  drawImages,
  cellAspect,
  viewing,
  modelName,
}: {
  readonly client: TuiClient;
  readonly threadId: ThreadId;
  readonly thread: TuiThread | null;
  readonly page: { readonly hasMoreHistory?: boolean; readonly loading?: boolean } | undefined;
  readonly width: number;
  readonly count: number;
  readonly expanded: boolean;
  readonly expandedToolGroups: ReadonlyMap<string, boolean>;
  readonly renderMarkdown: boolean;
  readonly unicode: boolean;
  readonly search: TranscriptSearch | null;
  readonly anchor: TranscriptAnchor | null;
  readonly setAnchor: (anchor: TranscriptAnchor | null) => void;
  /** Where the agent works, so its files read as relative paths. */
  readonly cwd: string | null;
  /** Folds tool calls into one line per run. */
  readonly compact: boolean;
  /** Set for Attenna, which tells the work in plain words. Must keep its identity. */
  readonly plain: ConversationContext["plain"];
  readonly drawImages: boolean;
  /** How much taller than wide a cell is. */
  readonly cellAspect: number;
  /** The picture open on its own, which stays loaded wherever the transcript is. */
  readonly viewing: TranscriptImage | null;
  /** Must keep its identity between renders, because every line depends on it. */
  readonly modelName: (instanceId: string, model: string) => string;
}) {
  const registry = useContext(RegistryContext);
  const { language } = useUi();
  const timeline = useMemo(
    () => (thread === null ? [] : projectRecordedThreadTimeline(thread)),
    // oxlint-disable-next-line react/memo-dependencies -- `t` writes the app's own words into these lines.
    [thread, language],
  );
  /** The message behind each prompt's rendered lines, keyed by line id. */
  const promptMessageIds = useMemo(
    () =>
      new Map<string, MessageId>(
        timeline.flatMap((row) =>
          row.source === "message" && row.kind === "user" ? [[row.id, row.sourceId]] : [],
        ),
      ),
    [timeline],
  );
  const { details, request } = useToolDetails(client, threadId);
  const images = useTranscriptImages(client, threadId);
  const imageSizes = drawImages && client.loadImage ? images.sizes : undefined;
  const lines = useMemo(
    () =>
      conversationLines(timeline, width, expanded, expandedToolGroups, renderMarkdown, unicode, {
        cwd,
        compact,
        plain,
        details,
        images: imageSizes,
        cellAspect,
        modelName,
      }),
    [
      timeline,
      width,
      expanded,
      expandedToolGroups,
      renderMarkdown,
      unicode,
      cwd,
      compact,
      plain,
      details,
      imageSizes,
      cellAspect,
      modelName,
    ],
  );
  const maxStart = Math.max(0, lines.length - count);
  const searchQuery = search?.query ?? "";
  const matches = useMemo(
    () =>
      searchQuery
        ? lines.flatMap((line, lineIndex) =>
            textMatches(line.text, searchQuery).map((match) => ({ ...match, lineIndex })),
          )
        : [],
    [lines, searchQuery],
  );
  const matchIndex = matches.length ? (search?.index ?? 0) % matches.length : 0;
  const prompts = useMemo(() => promptStarts(lines), [lines]);
  const anchorIndex = useMemo(
    () => (anchor === null ? -1 : resolveAnchorIndex(lines, anchor, width)),
    [lines, anchor, width],
  );
  const start =
    search && matches.length
      ? Math.min(maxStart, matches[matchIndex]!.lineIndex)
      : anchor === null
        ? maxStart
        : anchorIndex === -1
          ? // Nothing the reader saw is left, and the start of the conversation is never where they were.
            maxStart
          : Math.min(maxStart, anchorIndex);
  const [behind, catchUp] = useCatchUp(PAGE_GLIDE_MS);
  /** The first line on screen, which is on its way to `start` after a long move. */
  const shownStart = Math.max(0, Math.min(maxStart, start + behind));
  /** Call before a move to `next`. Anything further than a screen starts one screen away. */
  const glideTo = (next: number) => {
    const target = Math.max(0, Math.min(maxStart, next));
    catchUp(Math.max(-count, Math.min(count, shownStart - target)));
  };
  useEffect(() => {
    if (anchor && anchorIndex === -1 && page?.hasMoreHistory && !page.loading)
      client.loadOlder(registry, threadId);
  }, [client, registry, threadId, anchor, anchorIndex, page]);
  const near = lines.slice(Math.max(0, start - count), start + count * 2);
  useEffect(() => {
    const wanted = near.flatMap((line) => (line.image ? [line.image.of] : (line.wants ?? [])));
    images.request(viewing ? [viewing, ...wanted] : wanted);
  });
  useEffect(() => {
    request(
      wantedToolDetails(
        timeline,
        lines,
        { start, count },
        (row) => expandedToolGroups.get(`row:${row.id}`) ?? expanded,
      ),
    );
  });
  const anchorFor = useCallback(
    (line: ConversationLine): TranscriptAnchor => ({
      id: line.id,
      line: line.line,
      width,
      of: lineCount(lines, line.id),
      before: neighbors(lines, lines.indexOf(line), -1),
      after: neighbors(lines, lines.indexOf(line), 1),
    }),
    [lines, width],
  );
  /** Moves the viewport. Reaching the bottom returns to following live output. */
  const scrollTo = (next: number) => {
    const target = Math.max(0, Math.min(maxStart, next));
    const line = lines[target];
    catchUp(0);
    setAnchor(target === maxStart || line === undefined ? null : anchorFor(line));
  };
  /** The same for a page or more, with the lines passing by so the eye can follow. */
  const pageTo = (next: number) => {
    scrollTo(next);
    glideTo(next);
  };
  /** Moves the viewport and stays put even at the bottom, for reading with a text cursor. */
  const pinTo = (next: number) => {
    const line = lines[Math.max(0, Math.min(maxStart, next))];
    setAnchor(line ? anchorFor(line) : null);
  };
  /** Keeps what is on screen in place while a block opens or closes below the first line. */
  const holdFor = (id: string, opening: boolean) => {
    if (!opening && anchor?.peek) {
      setAnchor(null);
      return;
    }
    const line = lines[start];
    if (!line) return;
    setAnchor({
      // Closing the block the first line is in leaves only its heading to hold on to.
      ...(line.toolGroupId === id && !opening
        ? { ...anchorFor(line), id, line: 0 }
        : anchorFor(line)),
      ...(opening && (anchor === null || anchor.peek) ? { peek: true } : {}),
    });
  };
  return {
    lines,
    holdFor,
    images,
    matches,
    matchIndex,
    prompts,
    promptMessageIds,
    start,
    shownStart,
    maxStart,
    /** Lines waiting below the viewport while the reader is scrolled up. */
    linesBelow: anchor === null ? 0 : Math.max(0, lines.length - (start + count)),
    scrollTo,
    pageTo,
    glideTo,
    pinTo,
  };
}
