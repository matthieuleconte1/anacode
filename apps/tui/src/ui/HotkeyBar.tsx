import stringWidth from "string-width";
import { actionKeyLabel, asciiKeyLabel, formatChord, localKeys } from "../app/actions.ts";
import { Stack, Text } from "./primitives.tsx";
import { useUi } from "./context.tsx";
import { useActiveActions, type ActiveAction } from "./keymap.ts";

export interface HotkeyHint {
  readonly key: string;
  readonly label: string;
}

const hintWidth = (hint: HotkeyHint) =>
  stringWidth(hint.key) + 2 + (hint.label ? stringWidth(hint.label) + 1 : 0);

/** The key shown for an action here: `?` becomes F1 while a text field owns printable keys. */
function hintKey(action: ActiveAction, unicode: boolean) {
  const { definition, reachableKeys } = action;
  if (definition.keyLabel && reachableKeys.includes(definition.keys[0]!))
    return actionKeyLabel(definition, unicode);
  const first = reachableKeys[0];
  return first === undefined ? null : formatChord(first, unicode);
}

/** The focused region's own keys outrank anything lower layers offer at the same priority. */
const FOCUSED_BOOST = 10;

export function hintsFromActions(actions: readonly ActiveAction[], unicode = true) {
  const focusedScope = actions[0]?.scope;
  return actions
    .flatMap((action) => {
      const key = hintKey(action, unicode);
      if (key === null || action.definition.hint === undefined) return [];
      return [
        {
          id: action.id,
          key,
          label: action.label ?? action.title,
          priority:
            action.definition.hint >= 100
              ? action.definition.hint
              : Math.min(
                  99,
                  action.definition.hint + (action.scope === focusedScope ? FOCUSED_BOOST : 0),
                ),
        },
      ];
    })
    .toSorted((left, right) => right.priority - left.priority);
}

/**
 * Picks hints for two rows by priority, always keeping the pinned ones. The most useful keys stay
 * visible at every width, and nothing is ever cut mid-word.
 */
export function layoutHints(
  context: string,
  hints: readonly (HotkeyHint & { readonly priority: number })[],
  width: number,
  rows = 2,
) {
  // Below this width the pinned keys drop their labels rather than disappear.
  const pinned = hints
    .filter((hint) => hint.priority >= 100)
    .map((hint) => (width < 60 ? { ...hint, label: "" } : hint));
  const pinnedWidth = pinned.reduce((sum, hint) => sum + hintWidth(hint) + 1, 0);
  const contextWidth = stringWidth(context) + 1;
  const showContext = contextWidth + 18 <= width;
  const hintRows: [HotkeyHint[], HotkeyHint[]] = [[], []];
  // With one row left, everything goes on the row that holds the pinned keys.
  let first = rows === 1 ? width + 1 : showContext ? contextWidth : 0;
  let second = pinnedWidth;
  for (const hint of hints) {
    if (hint.priority >= 100) continue;
    const size = hintWidth(hint) + 1;
    if (first + size <= width) {
      hintRows[0].push(hint);
      first += size;
    } else if (second + size <= width) {
      hintRows[1].push(hint);
      second += size;
    }
  }
  const shownRows = [hintRows[0], hintRows[1]] as const;
  return { showContext, rows: shownRows, pinned: second > width ? [] : pinned };
}

/** The key bright and what it does quiet, the way opencode writes them. */
function Hint({ hint }: { readonly hint: HotkeyHint }) {
  return (
    <Stack height={1} flexShrink={0} flexDirection="row">
      <Text height={1} selectable={false}>
        {hint.key}
      </Text>
      {hint.label ? (
        <Text height={1} tone="muted" selectable={false}>{` ${hint.label}`}</Text>
      ) : null}
    </Stack>
  );
}

/** Keys every dialog answers to. The marked row and the "esc" in its corner already say so. */
const DIALOG_KEYS = ["Enter", "Esc", "↑↓", "Tab/↑↓", "PgUp/Dn"].flatMap((key) => [
  key,
  asciiKeyLabel(key),
]);

/** The dialog's own extra keys on one row, or nothing at all when it has none. */
export function DialogHints({ width }: { readonly width: number }) {
  const { capabilities } = useUi();
  const { actions } = useActiveActions();
  const scope = actions[0]?.scope;
  const known = new Set(DIALOG_KEYS.map(localKeys));
  const hints = hintsFromActions(
    actions.filter((action) => action.scope === scope),
    capabilities.unicode,
  ).filter((hint) => hint.priority < 100 && !known.has(hint.key));
  const shown = layoutHints("", hints, width).rows[0];
  if (shown.length === 0) return null;
  return (
    <Stack
      id="active-hotkeys"
      height={1}
      width="100%"
      flexShrink={0}
      flexDirection="row"
      overflow="hidden"
      justifyContent="center"
      gap={2}
    >
      {shown.map((hint) => (
        <Hint key={`${hint.key}:${hint.label}`} hint={hint} />
      ))}
    </Stack>
  );
}

/** One or two reserved rows of hints for whatever has focus, derived from the action table. */
export function HotkeyBar({ width, rows = 2 }: { readonly width: number; readonly rows?: 1 | 2 }) {
  const { capabilities } = useUi();
  const { actions, context } = useActiveActions();
  const hints = hintsFromActions(actions, capabilities.unicode);
  const layout = layoutHints(context, hints, width, rows);
  return (
    <Stack
      id="active-hotkeys"
      height={rows}
      width="100%"
      flexShrink={0}
      flexDirection="column"
      overflow="hidden"
    >
      {rows === 2 ? (
        <Stack height={1} width="100%" flexShrink={0} flexDirection="row" overflow="hidden" gap={2}>
          {layout.showContext ? (
            <Text height={1} flexShrink={0} tone="muted" selectable={false}>
              {context}
            </Text>
          ) : null}
          {layout.rows[0].map((hint) => (
            <Hint key={`${hint.key}:${hint.label}`} hint={hint} />
          ))}
        </Stack>
      ) : null}
      <Stack height={1} width="100%" flexShrink={0} flexDirection="row" overflow="hidden" gap={2}>
        {layout.rows[1].map((hint) => (
          <Hint key={`${hint.key}:${hint.label}`} hint={hint} />
        ))}
        <Stack flexGrow={1} minWidth={0} />
        {layout.pinned.map((hint) => (
          <Hint key={`${hint.key}:${hint.label}`} hint={hint} />
        ))}
      </Stack>
    </Stack>
  );
}
