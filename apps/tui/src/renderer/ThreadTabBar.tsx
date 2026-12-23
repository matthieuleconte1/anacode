import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useState } from "react";
import stringWidth from "string-width";
import type { ShelfStatus } from "../app/threadShelves.ts";
import { layoutTabs, tabOverflowWidth, type TabLayout } from "../app/threadTabs.ts";
import { mix } from "../ui/color.ts";
import { useUi } from "../ui/context.tsx";
import { coast, smootherstep, sweepIntensity } from "../ui/motionCurves.ts";
import { asciiPunctuation, Stack, Text } from "../ui/primitives.tsx";
import { inlineTerminalText } from "../ui/textLayout.ts";
import type { SemanticTheme } from "../ui/theme.ts";
import { useGlide, useMotion, useSteady } from "../ui/ThreadActivityIndicator.tsx";
import { t } from "../ui/language.ts";

/*
 * opencode's tab strip: the look and timings come from `component/session-tabs.tsx` and
 * `component/tab-pulse.tsx` of anomalyco/opencode (MIT). See NOTICE.
 */

/** The tab a conversation has before its first message. */
export const NEW_TAB = "new";
const GLIDE_MS = 180;
const SWEEP = { duration: 2_800, attack: 450, head: 4, tail: 18, opacity: 0.14 };
const DONE_PULSE = { duration: 1_200, attack: 0.12, opacity: 0.18 };
const GLOW = { tail: 12, opacity: 0.16 };
const FADE_WIDTH = 4;
/** How much of its project's color a tab takes: at rest, and on top of that when it is open. */
const TINT = { rest: 0.12, open: 0.2 };
/** Columns before the title: a gap, the indicator, a gap. */
const TITLE_START = 3;
/** Columns kept for the word that says what is happening, so the title holds still as it changes. */
const STATE_WIDTH = 10;
const TITLE_MINIMUM = 8;
const ACTION_HOLD_MS = 300;
const NO_ACTION: Atom.Atom<string | null> = Atom.make(null);
const spinnerFrames = ["⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏", "|/-\\"] as const;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export interface TabItem {
  readonly id: string;
  readonly title: string;
  readonly status: ShelfStatus;
  /** Its project's color. */
  readonly color?: string | undefined;
}

/** What a tab says next to its title. A working one says more when its steps are known. */
const STATE_WORDS: { readonly [Status in ShelfStatus]: string } = {
  approval: "Approve?",
  input: "Your turn",
  working: "Working",
  waiting: "Waiting",
  limited: "Limited",
  failed: "Failed",
  woke: "Woke",
  done: "Done",
  none: "",
};

type Phase = "busy" | "waiting" | "attention" | "unread" | "idle";
const phaseOf = (status: ShelfStatus): Phase =>
  status === "working"
    ? "busy"
    : status === "waiting"
      ? "waiting"
      : status === "approval" || status === "input"
        ? "attention"
        : status === "none"
          ? "idle"
          : "unread";

export function ThreadTabBar({
  tabs,
  activeId,
  action = NO_ACTION,
  width,
  onSelect,
  onClose,
  onMove,
  onNew,
  onMenu,
}: {
  readonly tabs: readonly TabItem[];
  readonly activeId: string;
  /** What the active conversation's agent is doing. Only its steps are streamed to this client. */
  readonly action?: Atom.Atom<string | null> | undefined;
  readonly width: number;
  readonly onSelect: (id: string) => void;
  readonly onClose: (id: string) => void;
  readonly onMove: (id: string, index: number) => void;
  readonly onNew: () => void;
  readonly onMenu: (id: string, position: { readonly x: number; readonly y: number }) => void;
}) {
  const { theme, capabilities } = useUi();
  const [hovered, setHovered] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [start, setStart] = useState(0);
  const composing = activeId === NEW_TAB;
  const active = tabs.findIndex((tab) => tab.id === activeId);
  const plus = composing ? 0 : 3;
  const layout = layoutTabs(tabs.length, active, Math.max(1, width - plus), start);
  if (layout.start !== start) setStart(layout.start);
  const visible = tabs.slice(layout.start, layout.start + layout.widths.length);
  const shown = useGlide(
    Object.fromEntries(
      visible.flatMap((tab, index) => [
        [`width:${tab.id}`, layout.widths[index]!],
        [`selection:${tab.id}`, tab.id === activeId ? 1 : 0],
      ]),
    ),
    `${width}`,
    GLIDE_MS,
  );
  const base = capabilities.color ? { backgroundColor: theme.background } : {};
  return (
    <Stack
      id="thread-tabs"
      width={width}
      height={1}
      flexShrink={0}
      flexDirection="row"
      overflow="hidden"
      {...base}
      onMouseUp={() => setDragging(null)}
      onMouseDragEnd={() => setDragging(null)}
    >
      <Overflow
        count={layout.before}
        text={`${capabilities.unicode ? "‹" : "<"}${layout.before} `}
      />
      {visible.map((tab, index) => {
        const tabWidth = Math.max(1, Math.round(shown[`width:${tab.id}`] ?? layout.widths[index]!));
        const lifted = hovered === tab.id || dragging === tab.id;
        return (
          <Stack
            key={tab.id}
            id={`tab-${tab.id}`}
            width={tabWidth}
            height={1}
            flexShrink={0}
            onMouseOver={() => setHovered(tab.id)}
            onMouseOut={() => setHovered((current) => (current === tab.id ? null : current))}
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (event.button === 2) {
                if (tab.id !== NEW_TAB) onMenu(tab.id, { x: event.x, y: event.y });
                return;
              }
              const column = event.x - (event.currentTarget?.screenX ?? 0);
              if (event.button === 1 || (lifted && column >= tabWidth - 3)) {
                onClose(tab.id);
                return;
              }
              if (tab.id !== NEW_TAB) setDragging(tab.id);
              onSelect(tab.id);
            }}
            onMouseDrag={(event) => {
              if (dragging !== tab.id) return;
              const slot = slotAt(layout, event.x);
              if (slot !== layout.start + index) onMove(tab.id, slot);
            }}
          >
            <Tab
              tab={tab}
              action={tab.id === activeId ? action : NO_ACTION}
              width={tabWidth}
              selected={tab.id === activeId}
              selection={shown[`selection:${tab.id}`] ?? 0}
              lifted={lifted}
            />
          </Stack>
        );
      })}
      <Overflow count={layout.after} text={` ${layout.after}${capabilities.unicode ? "›" : ">"}`} />
      {composing ? null : (
        <Stack
          id="tab-add"
          width={plus}
          height={1}
          flexShrink={0}
          onMouseOver={() => setHovered("add")}
          onMouseOut={() => setHovered((current) => (current === "add" ? null : current))}
          onMouseDown={(event) => {
            event.preventDefault();
            onNew();
          }}
        >
          <Text tone={hovered === "add" ? "text" : "muted"} selectable={false} wrapMode="none">
            {" + "}
          </Text>
        </Stack>
      )}
    </Stack>
  );
}

function Overflow({ count, text }: { readonly count: number; readonly text: string }) {
  if (count === 0) return null;
  return (
    <Text
      tone="muted"
      width={tabOverflowWidth(count)}
      flexShrink={0}
      selectable={false}
      wrapMode="none"
    >
      {text}
    </Text>
  );
}

/** The position of the tab under a column, for dropping a dragged one there. */
function slotAt(layout: TabLayout, x: number) {
  let edge = tabOverflowWidth(layout.before);
  for (const [index, width] of layout.widths.entries()) {
    edge += width;
    if (x < edge) return layout.start + index;
  }
  return layout.start + layout.widths.length - 1;
}

interface TabProps {
  readonly tab: TabItem;
  readonly action: Atom.Atom<string | null>;
  readonly width: number;
  readonly selected: boolean;
  /** 0 to 1 while the highlight moves between tabs. */
  readonly selection: number;
  readonly lifted: boolean;
}

/** Restarts the motion each time the conversation's phase changes. */
function Tab({ action, ...props }: TabProps) {
  const step = useSteady(useAtomValue(action), ACTION_HOLD_MS);
  const phase = phaseOf(props.tab.status);
  const [seen, setSeen] = useState({ phase, finished: false });
  if (seen.phase !== phase)
    setSeen({ phase, finished: seen.phase === "busy" || seen.phase === "waiting" });
  const word = t((props.tab.status === "working" ? step : null) ?? STATE_WORDS[props.tab.status]);
  return <TabFace key={phase} {...props} word={word} phase={phase} finished={seen.finished} />;
}

function indicatorOf(tab: TabItem, phase: Phase, elapsed: number | null, unicode: boolean) {
  if (tab.id === NEW_TAB) return "+";
  if (tab.status === "approval") return "!";
  if (tab.status === "input") return "?";
  if (tab.status === "failed" || tab.status === "limited") return unicode ? "✗" : "x";
  if (tab.status === "done") return unicode ? "✓" : "+";
  if (phase === "waiting" || phase === "unread") return unicode ? "•" : "*";
  if (phase === "idle") return " ";
  const frames = spinnerFrames[unicode ? 0 : 1];
  if (elapsed === null) return unicode ? "…" : "~";
  return frames[Math.floor(elapsed / 80) % frames.length]!;
}

const feedbackColor = (status: ShelfStatus, theme: SemanticTheme) =>
  status === "failed" || status === "limited"
    ? theme.danger
    : status === "approval" || status === "input"
      ? theme.warning
      : status === "waiting"
        ? theme.info
        : status === "done"
          ? theme.success
          : theme.accent;

function TabFace({
  tab,
  word,
  width,
  selected,
  selection,
  lifted,
  phase,
  finished,
}: Omit<TabProps, "action"> & {
  readonly word: string;
  readonly phase: Phase;
  readonly finished: boolean;
}) {
  const { theme, capabilities } = useUi();
  // Waiting sweeps like working does, in its own color and with a still mark.
  const waiting = phase === "waiting";
  const busy = phase === "busy" || waiting;
  const elapsed = useMotion(
    busy ? Number.POSITIVE_INFINITY : DONE_PULSE.duration,
    (busy || finished) && capabilities.color,
  );
  const indicator = indicatorOf(tab, phase, elapsed, capabilities.unicode);
  const title = inlineTerminalText(tab.title);
  const inner = Math.max(0, width - TITLE_START - (lifted ? 3 : 1));
  const state = word && inner >= STATE_WIDTH + TITLE_MINIMUM ? word.padStart(STATE_WIDTH) : "";
  const room = inner - state.length;
  const cells: { text: string; columns: number }[] = [];
  let used = 0;
  let cut = false;
  for (const { segment } of graphemes.segment(
    capabilities.unicode ? title : asciiPunctuation(title),
  )) {
    const columns = stringWidth(segment);
    if (used + columns > room) {
      cut = true;
      break;
    }
    cells.push({ text: segment, columns });
    used += columns;
  }
  const close = lifted && width > TITLE_START + 3 ? (capabilities.unicode ? "✕" : "x") : " ";
  if (!capabilities.color)
    return (
      <Text strong={selected} width={width} height={1} selectable={false} wrapMode="none">
        {` ${selected && phase === "idle" ? ">" : indicator} ${cells.map((cell) => cell.text).join("")}${" ".repeat(room - used)}${state}${lifted ? ` ${close} ` : " "}`}
      </Text>
    );

  const surface = mix(lifted ? theme.panel : theme.background, theme.selection, selection);
  const background = tab.color
    ? mix(surface, tab.color, TINT.rest + TINT.open * selection)
    : surface;
  const feedback = feedbackColor(tab.status, theme);
  const pulse = waiting ? feedback : mix(background, theme.text, 0.45);
  const glows = phase === "attention" || (phase === "unread" && !selected);
  const glowTail = Math.min(GLOW.tail, Math.max(1, width - 2));
  const cycles = (elapsed ?? 0) / SWEEP.duration;
  const front = (progress: number) =>
    -SWEEP.head + coast(progress % 1) * (width - 1 + SWEEP.tail + SWEEP.head);
  const done = (elapsed ?? DONE_PULSE.duration) / DONE_PULSE.duration;
  const flash =
    done < DONE_PULSE.attack
      ? smootherstep(done / DONE_PULSE.attack)
      : 1 - smootherstep((done - DONE_PULSE.attack) / (1 - DONE_PULSE.attack));
  const paint = (column: number) => {
    let color = background;
    if (glows)
      color = mix(
        color,
        feedback,
        smootherstep(1 - Math.max(0, column - 1) / glowTail) * GLOW.opacity,
      );
    if (elapsed === null) return color;
    if (!busy) return mix(color, theme.accent, flash * DONE_PULSE.opacity);
    const light = Math.max(
      sweepIntensity(column, front(cycles), SWEEP.head, SWEEP.tail),
      // The second sweep joins half a turn later, so there is always one on its way.
      cycles < 0.5 ? 0 : sweepIntensity(column, front(cycles + 0.5), SWEEP.head, SWEEP.tail),
    );
    return mix(color, pulse, light * SWEEP.opacity * smootherstep(elapsed / SWEEP.attack));
  };
  const ink = lifted ? theme.text : mix(theme.muted, theme.text, selection);
  const spans: { at: number; text: string; fg: string; bg: string }[] = [];
  const add = (text: string, column: number, fg: string) => {
    const bg = paint(column);
    const last = spans.at(-1);
    if (last?.fg === fg && last.bg === bg) last.text += text;
    else spans.push({ at: column, text, fg, bg });
  };
  if (tab.color && capabilities.unicode)
    add("▎", 0, mix(background, tab.color, 0.6 + 0.4 * selection));
  else add(" ", 0, ink);
  add(indicator, 1, phase === "idle" ? ink : feedback);
  add(" ", 2, ink);
  let column = TITLE_START;
  for (const cell of cells) {
    const left = used - (column - TITLE_START);
    const faded = cut && used > FADE_WIDTH && left <= FADE_WIDTH;
    add(cell.text, column, faded ? mix(paint(column), ink, left / (FADE_WIDTH + 1)) : ink);
    column += cell.columns;
  }
  const stateStart = TITLE_START + room;
  while (state && column < stateStart) {
    add(" ", column, ink);
    column += 1;
  }
  for (const letter of state) {
    add(letter, column, mix(theme.muted, feedback, 0.4 + 0.6 * selection));
    column += 1;
  }
  while (column < width) {
    add(lifted && column === width - 2 ? close : " ", column, ink);
    column += 1;
  }
  return (
    <Text strong={selected} width={width} height={1} selectable={false} wrapMode="none">
      {spans.map((span) => (
        <span key={span.at} fg={span.fg} bg={span.bg}>
          {span.text}
        </span>
      ))}
    </Text>
  );
}
