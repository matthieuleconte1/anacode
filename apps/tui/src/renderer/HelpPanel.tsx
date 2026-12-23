import { useState } from "react";
import {
  ACTION_SCOPES,
  actionDefinition,
  helpKeyLabel,
  allActions,
  type ActionId,
  type ActionDefinition,
  type ActionScope,
} from "../app/actions.ts";
import { appCommandsIn } from "../features/chat/appCommands.ts";
import { useUi } from "../ui/context.tsx";
import type { Face } from "../ui/face.ts";
import { useActiveActions, useKeyLayer } from "../ui/keymap.ts";
import { Stack, Text } from "../ui/primitives.tsx";
import { t } from "../ui/language.ts";

interface HelpRow {
  readonly id: string;
  readonly heading: boolean;
  readonly keys: string;
  readonly title: string;
}

const row = (id: string, keys: string, title: string): HelpRow => ({
  id,
  heading: false,
  keys,
  title,
});
const heading = (title: string): HelpRow => ({
  id: `heading:${title}`,
  heading: true,
  keys: "",
  title,
});

/** What a new user needs first, in the order they are likely to need it. */
const BASICS: ReadonlyArray<readonly [ActionId | "@", string]> = [
  ["composer.shellMode", "Run a shell command yourself"],
  ["composer.skills", "Use a command or a skill"],
  ["@", "Mention a file"],
  ["composer.newline", "Start a new line"],
  ["composer.escape", "Interrupt the agent. Twice: clear the message, or rewind"],
  ["composer.cycleMode", "Change what the agent may do without asking"],
  ["composer.openTranscript", "Read the detailed transcript"],
  ["composer.searchHistory", "Search your earlier prompts"],
  ["commandPalette.toggle", "Find any command or conversation"],
  ["app.quit", "Exit. Press it twice"],
];

function helpRows(
  actions: ReturnType<typeof useActiveActions>["actions"],
  where: "thread" | "home",
  face: Face,
  keyColumn: (definition: ActionDefinition) => string,
): readonly HelpRow[] {
  const here = new Set<string>();
  const writing = actions.some((action) => action.scope === "composer");
  const result: HelpRow[] = writing
    ? [
        heading(t("Basics")),
        ...BASICS.map(([id, title]) =>
          row(`basics:${id}`, id === "@" ? id : keyColumn(actionDefinition(id)), t(title)),
        ),
        heading(t("Commands")),
        ...appCommandsIn(where, face).map((command) =>
          row(`command:${command.name}`, `/${command.name}`, t(command.detail).replace(/\.$/u, "")),
        ),
      ]
    : [];
  const byScope = new Map<ActionScope, HelpRow[]>();
  for (const action of actions) {
    if (action.definition.keys.length === 0) continue;
    if (action.reachableKeys.length === 0 && action.scope !== "app") continue;
    here.add(action.id);
    const rows = byScope.get(action.scope) ?? [];
    rows.push(row(action.id, keyColumn(action.definition), action.title));
    byScope.set(action.scope, rows);
  }
  for (const [scope, entries] of byScope) {
    result.push(
      heading(
        scope === "app" ? t(ACTION_SCOPES.app.title) : t`Here: ${t(ACTION_SCOPES[scope].title)}`,
      ),
      ...entries,
    );
  }
  const otherScopes = new Map<ActionScope, HelpRow[]>();
  for (const [id, definition] of allActions()) {
    if (here.has(id) || definition.keys.length === 0) continue;
    if (definition.scope === "quit" || definition.scope === "help") continue;
    const entries = otherScopes.get(definition.scope) ?? [];
    entries.push(row(id, keyColumn(definition), t(definition.title)));
    otherScopes.set(definition.scope, entries);
  }
  for (const [scope, entries] of otherScopes) {
    result.push(heading(t(ACTION_SCOPES[scope].title)), ...entries);
  }
  return result;
}

/** The basics and commands, then every key for the screen underneath, then all the others. */
export function HelpPanel({
  active,
  height,
  where,
  onClose,
}: {
  readonly active: boolean;
  readonly height: number;
  /** Which slash commands to list. */
  readonly where: "thread" | "home";
  readonly onClose: () => void;
}) {
  const { capabilities, cursor, face } = useUi();
  const { actions } = useActiveActions("help");
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState<string | null>(null);
  const keyColumn = (definition: ActionDefinition) =>
    helpKeyLabel(definition, capabilities.unicode);
  const rows = helpRows(actions, where, face, keyColumn);
  const needle = filter?.trim().toLocaleLowerCase() ?? "";
  // Each group stands apart from the one above it.
  const visible: readonly (HelpRow | null)[] = needle
    ? rows.filter(
        (entry) =>
          !entry.heading && `${entry.keys} ${entry.title}`.toLocaleLowerCase().includes(needle),
      )
    : rows.flatMap((entry, index) => (entry.heading && index > 0 ? [null, entry] : [entry]));
  const spacious = height >= 12;
  const count = Math.max(1, height - (spacious ? 5 : 2));
  const maximum = Math.max(0, visible.length - count);
  const start = Math.min(offset, maximum);
  const scroll = (next: number) => setOffset(Math.max(0, Math.min(maximum, next)));
  useKeyLayer("help", {
    active,
    modal: true,
    typing: filter !== null,
    bindings: {
      "help.close": () => {
        if (filter !== null) {
          setFilter(null);
          setOffset(0);
        } else onClose();
      },
      "help.up": { enabled: filter === null, run: () => scroll(start - 1) },
      "help.down": { enabled: filter === null, run: () => scroll(start + 1) },
      "help.pageUp": () => scroll(start - count),
      "help.pageDown": () => scroll(start + count),
      "help.filter": { enabled: filter === null, run: () => setFilter("") },
    },
  });
  const width = Math.min(16, Math.max(...rows.map((entry) => entry.keys.length), 8));
  return (
    <Stack id="help-panel" width="100%" height="100%" flexDirection="column">
      {spacious ? <Stack height={1} flexShrink={0} /> : null}
      <Stack height={1} flexShrink={0} flexDirection="row">
        {filter !== null ? (
          <>
            <Text tone="accent" flexShrink={0}>
              {t("Filter:")}{" "}
            </Text>
            <input
              id="help-filter"
              flexGrow={1}
              focused={active}
              value={filter}
              cursorStyle={cursor.style}
              onInput={(value) => {
                setFilter(value);
                setOffset(0);
              }}
            />
          </>
        ) : (
          <Text height={1} tone="muted" wrapMode="none" truncate>
            {capabilities.unicode
              ? t("Type / to search · ↑↓ to scroll")
              : t("Type / to search, Up/Dn to scroll")}
          </Text>
        )}
      </Stack>
      {spacious ? <Stack height={1} flexShrink={0} /> : null}
      <Stack flexGrow={1} minHeight={0} flexDirection="column" overflow="hidden">
        {visible.length === 0 ? (
          <Text tone="muted">{t("No actions match. Esc clears the filter.")}</Text>
        ) : (
          visible.slice(start, start + count).map((entry, index) =>
            entry === null ? (
              <Stack key={`space:${start + index}`} height={1} flexShrink={0} />
            ) : entry.heading ? (
              <Text
                key={entry.id}
                height={1}
                flexShrink={0}
                tone="accent"
                strong
                wrapMode="none"
                truncate
              >
                {entry.title}
              </Text>
            ) : (
              <Stack key={entry.id} height={1} flexShrink={0} flexDirection="row">
                <Text
                  height={1}
                  width={width + 2}
                  flexShrink={0}
                  wrapMode="none"
                  tone="text"
                  strong
                >
                  {entry.keys.slice(0, width + 1)}
                </Text>
                <Text height={1} flexGrow={1} minWidth={0} wrapMode="none" truncate tone="muted">
                  {` ${entry.title}`}
                </Text>
              </Stack>
            ),
          )
        )}
      </Stack>
      {spacious ? <Stack height={1} flexShrink={0} /> : null}
      <Text height={1} flexShrink={0} tone="muted" wrapMode="none" truncate>
        {visible.length > count
          ? t`${start + 1}-${Math.min(visible.length, start + count)} of ${visible.length}`
          : ""}
      </Text>
    </Stack>
  );
}
