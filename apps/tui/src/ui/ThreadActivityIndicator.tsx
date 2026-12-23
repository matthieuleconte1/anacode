import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { isThreadWorking, type ThreadActivityPhase } from "../features/chat/threadActivity.ts";
import { createActivityClock, SPINNER_FRAMES, type ActivityClock } from "./activityClock.ts";
import { useUi } from "./context.tsx";
import { settle } from "./motionCurves.ts";
import { Text } from "./primitives.tsx";
import type { ThemeToken } from "./theme.ts";
import { t } from "./language.ts";

const ClockContext = createContext<ActivityClock | null>(null);
const AnimationVisibleContext = createContext(true);

/** Everything under a hidden gate stops animating, including components that don't know it's hidden. */
export function AnimationGate({
  visible,
  children,
}: {
  readonly visible: boolean;
  readonly children?: ReactNode;
}) {
  return (
    <AnimationVisibleContext.Provider value={visible}>{children}</AnimationVisibleContext.Provider>
  );
}
const fallbackClock = createActivityClock();
const unicodeFrames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const asciiFrames = "|/-\\|/-\\|/";

/** One step of the working spinner. Every spinner on screen turns on the same clock. */
export function useSpinner() {
  const { frame } = useActivityClock();
  const { capabilities } = useUi();
  return (capabilities.unicode ? unicodeFrames : asciiFrames)[frame % SPINNER_FRAMES]!;
}

const phases: Record<
  ThreadActivityPhase,
  {
    readonly label: string;
    readonly badge: string;
    readonly glyph: string;
    readonly tone: ThemeToken;
  }
> = {
  idle: { label: "Ready", badge: "   ", glyph: " ", tone: "muted" },
  starting: { label: "Starting", badge: "...", glyph: "…", tone: "accent" },
  running: { label: "Working", badge: "...", glyph: "…", tone: "accent" },
  waiting_for_approval: { label: "Approval needed", badge: "[!]", glyph: "△", tone: "warning" },
  waiting_for_input: { label: "Needs input", badge: "[?]", glyph: "?", tone: "warning" },
  completed: { label: "Done", badge: "[+]", glyph: "✓", tone: "muted" },
  failed: { label: "Failed", badge: "[x]", glyph: "✗", tone: "danger" },
  stale: { label: "Status unavailable", badge: "[~]", glyph: "~", tone: "muted" },
};

export function ActivityClockProvider({
  children,
  clock,
}: {
  readonly children?: ReactNode;
  readonly clock?: ActivityClock;
}) {
  const inherited = useContext(ClockContext);
  const [own] = useState(createActivityClock);
  return (
    <ClockContext.Provider value={clock ?? inherited ?? own}>{children}</ClockContext.Provider>
  );
}

const noSubscription = () => () => undefined;

/** Hidden or animation-free screens read the clock once and never subscribe, so nothing ticks. */
export function useActivityClock(live = true) {
  const clock = useContext(ClockContext) ?? fallbackClock;
  const { capabilities } = useUi();
  const visible = useContext(AnimationVisibleContext);
  const subscribe =
    live && visible && capabilities.animation !== false ? clock.subscribe : noSubscription;
  const [frozen] = useState(() => ({ frame: 0, now: Date.now() }));
  const snapshot = useSyncExternalStore(subscribe, clock.snapshot, clock.snapshot);
  return subscribe === noSubscription ? { ...frozen, now: Date.now() } : snapshot;
}

/**
 * Milliseconds since this component appeared, for sweeps and fades. `null` once `durationMs` has
 * passed, or whenever motion is off, so a finished or hidden animation costs nothing.
 */
export function useMotion(durationMs = Number.POSITIVE_INFINITY, live = true) {
  const clock = useContext(ClockContext) ?? fallbackClock;
  const { capabilities } = useUi();
  const visible = useContext(AnimationVisibleContext);
  const [startedAt] = useState(() => Date.now());
  const [finished, setFinished] = useState(false);
  const running = live && visible && !finished && capabilities.animation !== false;
  const beat = Number.isFinite(durationMs) ? clock.motion : clock.sweep;
  const now = useSyncExternalStore(running ? beat.subscribe : noSubscription, beat.now, beat.now);
  const elapsed = Math.max(0, now - startedAt);
  if (running && elapsed >= durationMs) setFinished(true);
  return running && elapsed < durationMs ? elapsed : null;
}

/** Follows `value` once it has held for `holdMs`, so steps too short to read never flash by. */
export function useSteady<Value>(value: Value, holdMs: number) {
  const clock = useContext(ClockContext) ?? fallbackClock;
  const [steady, setSteady] = useState(value);
  useEffect(
    () => (value === steady ? undefined : clock.after(holdMs, () => setSteady(value))),
    [clock, holdMs, steady, value],
  );
  return steady;
}

type GlideValues = Readonly<Record<string, number>>;

/**
 * Eases from the numbers on screen to `target` each time they change. A key seen for the first time
 * grows from zero. A new `jump` shows the target at once, for changes that are not motion.
 */
export function useGlide(target: GlideValues, jump: string, durationMs: number): GlideValues {
  const clock = useContext(ClockContext) ?? fallbackClock;
  const { capabilities } = useUi();
  const visible = useContext(AnimationVisibleContext);
  const [glide, setGlide] = useState({ target, jump, from: target, startedAt: 0, moving: false });
  const animated = capabilities.animation !== false && visible;
  const running = glide.moving && animated;
  const now = useSyncExternalStore(
    running ? clock.motion.subscribe : noSubscription,
    clock.motion.now,
    clock.motion.now,
  );
  const progress = running ? Math.max(0, Math.min(1, (now - glide.startedAt) / durationMs)) : 1;
  const eased = settle(progress);
  const shown = Object.fromEntries(
    Object.entries(glide.target).map(([key, value]) => {
      const from = glide.from[key] ?? 0;
      return [key, from + (value - from) * eased];
    }),
  );
  const keys = Object.keys(target);
  const changed =
    keys.length !== Object.keys(glide.target).length ||
    keys.some((key) => target[key] !== glide.target[key]);
  if (changed || jump !== glide.jump)
    setGlide({
      target,
      jump,
      from: shown,
      startedAt: Date.now(),
      moving: animated && changed && jump === glide.jump,
    });
  else if (glide.moving && progress >= 1) setGlide({ ...glide, moving: false });
  return shown;
}

/**
 * The rest of a move that already happened: `begin(12)` returns 12, then less, then 0. What follows
 * it can use the new place at once while the screen catches up.
 */
export function useCatchUp(durationMs: number): readonly [number, (distance: number) => void] {
  const clock = useContext(ClockContext) ?? fallbackClock;
  const { capabilities } = useUi();
  const visible = useContext(AnimationVisibleContext);
  const [move, setMove] = useState({ distance: 0, startedAt: 0 });
  const animated = capabilities.animation !== false && visible;
  const running = animated && move.distance !== 0;
  const now = useSyncExternalStore(
    running ? clock.motion.subscribe : noSubscription,
    clock.motion.now,
    clock.motion.now,
  );
  const progress = running ? Math.max(0, (now - move.startedAt) / durationMs) : 1;
  if (running && progress >= 1) setMove({ distance: 0, startedAt: 0 });
  return [
    progress >= 1 ? 0 : Math.round(move.distance * (1 - settle(progress))),
    (distance) => {
      if (distance !== 0 || move.distance !== 0)
        setMove({ distance: animated ? distance : 0, startedAt: Date.now() });
    },
  ];
}

/**
 * True briefly after `value` changes, to point at a row whose state just changed. It never runs on
 * first render, never repeats, and stays off when animation is off.
 */
export function useChangeHighlight(value: string, durationMs = 800) {
  const clock = useContext(ClockContext) ?? fallbackClock;
  const { capabilities } = useUi();
  const [highlighted, setHighlighted] = useState(false);
  const previous = useRef(value);
  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    if (capabilities.animation === false) return;
    setHighlighted(true);
    return clock.after(durationMs, () => setHighlighted(false));
  }, [value, durationMs, clock, capabilities.animation]);
  return highlighted;
}

export function useLocalDay() {
  const clock = useContext(ClockContext) ?? fallbackClock;
  return useSyncExternalStore(clock.subscribeDay, clock.localDay, clock.localDay);
}

function Working({
  compact,
  phase,
}: {
  readonly compact: boolean;
  readonly phase: ThreadActivityPhase;
}) {
  const spinner = useSpinner();
  return (
    <Text
      height={1}
      flexShrink={0}
      {...(compact ? { width: 4 } : {})}
      tone="accent"
      wrapMode="none"
    >
      {compact ? `  ${spinner} ` : `${spinner} ${t(phases[phase].label)}`}
    </Text>
  );
}

export function ThreadActivityIndicator({
  phase,
  compact = false,
  visible = true,
}: {
  readonly phase: ThreadActivityPhase;
  readonly compact?: boolean;
  readonly visible?: boolean;
}) {
  const { capabilities } = useUi();
  const gateVisible = useContext(AnimationVisibleContext);
  if (visible && gateVisible && capabilities.animation !== false && isThreadWorking(phase))
    return <Working compact={compact} phase={phase} />;
  const style = phases[phase];
  return (
    <Text
      height={1}
      flexShrink={0}
      {...(compact ? { width: 4 } : {})}
      tone={style.tone}
      wrapMode="none"
    >
      {compact
        ? ` ${capabilities.unicode ? ` ${style.glyph} ` : style.badge}`
        : phase === "idle"
          ? t(style.label)
          : `${capabilities.unicode ? style.glyph : style.badge} ${t(style.label)}`}
    </Text>
  );
}
