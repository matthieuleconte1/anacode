import { useEffect, useState } from "react";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { Stack, Text } from "./primitives.tsx";
import { resolveGlyph } from "./glyphs.tsx";
import stringWidth from "string-width";
import { useThemeColor, useUi } from "./context.tsx";
import { barBorderCharacters } from "./Panel.tsx";
import { useSpinner } from "./ThreadActivityIndicator.tsx";

export interface Toast {
  readonly text: string;
  readonly failed: boolean;
  /** For what is worth more time than a confirmation. */
  readonly holdMs?: number;
}

/** Holds a toast long enough to read, then clears it. Replacing the toast restarts the wait. */
export function useToast(durationMs = 2_000) {
  const [toast, setToast] = useState<Toast | null>(null);
  useEffect(() => {
    if (!toast) return;
    const fiber = Effect.runFork(
      Effect.sleep(toast.holdMs ?? durationMs).pipe(
        Effect.andThen(
          Effect.sync(() => setToast((current) => (current === toast ? null : current))),
        ),
      ),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [toast, durationMs]);
  return [toast, setToast] as const;
}

/** opencode's toast: a raised card in the top right corner with a colored line on each side. */
export function ToastCard({ toast, width }: { readonly toast: Toast; readonly width: number }) {
  const { capabilities } = useUi();
  const tone = useThemeColor(toast.failed ? "danger" : "success");
  const background = useThemeColor("element");
  const room = Math.max(8, Math.min(60, width - 6)) - 6;
  const text = capabilities.color
    ? toast.text
    : `${resolveGlyph(toast.failed ? "error" : "success", capabilities.unicode)} ${toast.text}`;
  return (
    <Stack
      id="toast"
      position="absolute"
      top={1}
      right={2}
      zIndex={120}
      border={["left", "right"]}
      customBorderChars={
        capabilities.unicode ? barBorderCharacters : { ...barBorderCharacters, vertical: "|" }
      }
      paddingX={2}
      paddingY={capabilities.color ? 1 : 0}
      {...(tone ? { borderColor: tone } : {})}
      {...(background ? { backgroundColor: background } : {})}
    >
      <Text wrapMode="word" width={Math.min(room, stringWidth(text))}>
        {text}
      </Text>
    </Stack>
  );
}

/** Says when this window is not following the server, which nothing else on the screen would show. */
export function ConnectionBadge({
  status,
  connected,
  failed,
}: {
  readonly status: string;
  readonly connected: boolean;
  readonly failed: boolean;
}) {
  const background = useThemeColor("element");
  const { capabilities } = useUi();
  const shown = useDelayedFlag(!connected, 500);
  if (!shown) return null;
  return (
    <Stack
      id="connection-badge"
      position="absolute"
      top={1}
      right={2}
      zIndex={110}
      flexDirection="row"
      paddingX={2}
      {...(background ? { backgroundColor: background } : {})}
    >
      {failed ? (
        <Text height={1} tone="danger" wrapMode="none">
          {`${resolveGlyph("error", capabilities.unicode)} ${status}`}
        </Text>
      ) : (
        <Spinning label={`${status}...`} />
      )}
    </Stack>
  );
}

function Spinning({ label }: { readonly label: string }) {
  const frame = useSpinner();
  return (
    <Text height={1} tone="muted" wrapMode="none">
      {`${frame} ${label}`}
    </Text>
  );
}

/** True only after `active` has held for the delay, so fast work never flashes a spinner. */
export function useDelayedFlag(active: boolean, delayMs = 200) {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    if (!active) {
      setElapsed(false);
      return;
    }
    const fiber = Effect.runFork(
      Effect.sleep(delayMs).pipe(Effect.andThen(Effect.sync(() => setElapsed(true)))),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [active, delayMs]);
  return active && elapsed;
}
