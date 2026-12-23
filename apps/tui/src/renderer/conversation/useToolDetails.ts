import { RegistryContext } from "@effect/atom-react";
import type { ThreadId } from "@t3tools/contracts";
import { useContext, useEffect, useRef, useState } from "react";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import type { TimelineActivityRow, TimelineRow } from "../../features/chat/timeline.ts";
import { showsOutput, type ConversationLine } from "../../ui/conversationLines.ts";

/** How many calls load at once. Opening a long thread asks for a screenful, not the whole history. */
const CONCURRENCY = 4;
/** Longer output is cut here. Nobody reads further in a terminal, and wrapping it all is slow. */
const MAX_CHARACTERS = 200_000;

export type ToolDetails = ReadonlyMap<string, string | null>;
const NONE: ToolDetails = new Map();

/**
 * Loads what tool calls printed or changed. The server leaves both out of a thread, so this asks for
 * the calls that are on screen or about to be, and keeps the answers while the thread is open.
 */
export function useToolDetails(client: TuiClient, threadId: ThreadId) {
  const registry = useContext(RegistryContext);
  const [details, setDetails] = useState<ToolDetails>(NONE);
  const queue = useRef<string[]>([]);
  const requested = useRef(new Set<string>());
  const running = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const pump = () => {
    const load = client.toolDetail;
    if (!load || !mounted.current) return;
    while (running.current < CONCURRENCY) {
      const itemId = queue.current.shift();
      if (itemId === undefined) return;
      running.current += 1;
      void load(registry, threadId, itemId)
        // The call still shows without its output, and asking again would fail the same way.
        .catch(() => null)
        .then((detail) => {
          running.current -= 1;
          if (!mounted.current) return;
          setDetails((current) =>
            new Map(current).set(itemId, detail === null ? null : detail.slice(0, MAX_CHARACTERS)),
          );
          pump();
        });
    }
  };
  /** Asks for calls that are not loaded yet. Safe to repeat. */
  const request = (itemIds: readonly string[]) => {
    const missing = itemIds.filter((itemId) => !requested.current.has(itemId));
    if (missing.length === 0 || !client.toolDetail) return;
    for (const itemId of missing) requested.current.add(itemId);
    queue.current.push(...missing);
    pump();
  };
  return { details, request };
}

/** The calls near the viewport that show output the server has not sent. */
export function wantedToolDetails(
  rows: readonly TimelineRow[],
  lines: readonly ConversationLine[],
  viewport: { readonly start: number; readonly count: number },
  isOpen: (row: TimelineActivityRow) => boolean,
): readonly string[] {
  const near = new Set(
    lines
      .slice(Math.max(0, viewport.start - viewport.count), viewport.start + viewport.count * 2)
      .map((line) => line.id),
  );
  return rows.flatMap((row) =>
    row.source === "activity" &&
    row.detailWithheld === true &&
    row.status !== "inProgress" &&
    near.has(row.id) &&
    (showsOutput(row.tool?.group) || isOpen(row))
      ? [row.sourceId]
      : [],
  );
}
