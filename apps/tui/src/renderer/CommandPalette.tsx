import { useEffect, useMemo, useState } from "react";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { useUi } from "../ui/context.tsx";
import { useKeyLayer } from "../ui/keymap.ts";
import { fuzzyScore } from "../ui/fuzzy.ts";
import { ListView } from "../ui/ListView.tsx";
import { EmptyState } from "../ui/StateMessage.tsx";
import { SelectionRow } from "../ui/SelectionRow.tsx";
import { Stack, Text } from "../ui/primitives.tsx";
import { FormInput } from "../ui/FormField.tsx";
import { t } from "../ui/language.ts";

export interface CommandPaletteItem {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly keywords?: string;
  readonly kind?: "command" | "entity";
  /** The key that runs this directly, shown so the palette teaches it. */
  readonly shortcut?: string;
  /** Higher sorts first on an empty query, and breaks ties while filtering. */
  readonly rank?: number;
  /** The choice in effect now, marked with a dot. */
  readonly current?: boolean;
  /** The heading this sits under until something is typed. Groups keep the order of `items`. */
  readonly group?: string;
}

type ListedRow =
  | { readonly heading: string; readonly spaced: boolean }
  | { readonly item: CommandPaletteItem; readonly index: number };

/** The items with a heading before each group. */
function listRows(items: readonly CommandPaletteItem[], grouped: boolean): readonly ListedRow[] {
  return items.flatMap((item, index): readonly ListedRow[] => {
    const row = { item, index };
    if (!grouped || !item.group || item.group === items[index - 1]?.group) return [row];
    return [{ heading: t(item.group), spaced: index > 0 }, row];
  });
}

/** A leading `>` keeps only commands, like editor palettes. */
function parseQuery(raw: string) {
  const commandsOnly = raw.trimStart().startsWith(">");
  return { commandsOnly, query: commandsOnly ? raw.trimStart().slice(1) : raw };
}

/** Label matches rank by quality. Keywords, details, and message text still find an item below them. */
function score(item: CommandPaletteItem, query: string) {
  const label = fuzzyScore(query, item.label);
  if (label !== null) return label;
  const haystack = `${item.label} ${item.detail} ${item.keywords ?? ""}`.toLocaleLowerCase();
  return query
    .trim()
    .toLocaleLowerCase()
    .split(/\s+/u)
    .every((token) => haystack.includes(token))
    ? 100
    : null;
}

/** Groups in the order they first appear, then the highest rank first. */
function byGroupThenRank(items: readonly CommandPaletteItem[]) {
  const order = new Map<string | undefined, number>();
  for (const item of items) if (!order.has(item.group)) order.set(item.group, order.size);
  return (left: CommandPaletteItem, right: CommandPaletteItem) =>
    order.get(left.group)! - order.get(right.group)! || (right.rank ?? 0) - (left.rank ?? 0);
}

/** A search the server runs next to the filtering done here. */
export interface PaletteSearch {
  /** What the server was last asked for. */
  readonly query: string;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly debounceMs: number;
}

export function CommandPalette({
  items,
  height,
  active,
  search,
  placeholder,
  initialId,
  initialQuery = "",
  footer,
  fromQuery,
  onHighlight,
  onSearchQueryChange,
  onChoose,
  onClose,
}: {
  readonly items: readonly CommandPaletteItem[];
  readonly height: number;
  readonly active: boolean;
  /** Left out by lists that only filter their own rows. */
  readonly search?: PaletteSearch;
  readonly placeholder?: string;
  /** Where the cursor starts. */
  readonly initialId?: string;
  readonly initialQuery?: string;
  /** Replaces the position counter. */
  readonly footer?: string;
  /** The one row to offer for text that is not a search, such as a pasted link. */
  readonly fromQuery?: (query: string) => CommandPaletteItem | null;
  /** Told whenever the cursor lands on another item. */
  readonly onHighlight?: (id: string) => void;
  readonly onSearchQueryChange?: (query: string) => void;
  readonly onChoose: (id: string, query: string) => void;
  readonly onClose: () => void;
}) {
  const { face } = useUi();
  const [query, setQuery] = useState(initialQuery);
  const [cursor, setCursor] = useState(() =>
    Math.max(
      0,
      items.toSorted(byGroupThenRank(items)).findIndex((item) => item.id === initialId),
    ),
  );
  const parsed = parseQuery(query);
  const matches = useMemo(() => {
    const { commandsOnly, query: needle } = parseQuery(query);
    if (!needle.trim())
      return items
        .filter((item) => !commandsOnly || item.kind === "command")
        .toSorted(byGroupThenRank(items));
    return items
      .flatMap((item) => {
        if (commandsOnly && item.kind !== "command") return [];
        const value = score(item, needle);
        return value === null ? [] : [{ item, value: value + (item.rank ?? 0) / 10_000 }];
      })
      .toSorted((left, right) => right.value - left.value)
      .map(({ item }) => item);
  }, [items, query]);
  const offered = fromQuery?.(query);
  const filtered = offered ? [offered] : matches;
  const normalizedQuery = parsed.commandsOnly ? "" : query.trim().slice(0, 200);
  const searchPending =
    search !== undefined && normalizedQuery.length >= 2 && normalizedQuery !== search.query;
  const searchDebounceMs = search?.debounceMs ?? 0;
  useEffect(() => {
    if (normalizedQuery.length < 2 || searchDebounceMs === 0 || !onSearchQueryChange) return;
    const fiber = Effect.runFork(
      Effect.sleep(searchDebounceMs).pipe(
        Effect.andThen(Effect.sync(() => onSearchQueryChange(normalizedQuery))),
      ),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [normalizedQuery, onSearchQueryChange, searchDebounceMs]);
  const selected = Math.max(0, Math.min(cursor, filtered.length - 1));
  const listed = useMemo(() => listRows(filtered, !parsed.query.trim()), [filtered, parsed.query]);
  const listedSelection = listed.findIndex((row) => "item" in row && row.index === selected);
  const choose = () => {
    const item = filtered[selected];
    if (item) onChoose(item.id, query);
  };
  const moveTo = (index: number) => {
    setCursor(index);
    const item = filtered[index];
    if (item) onHighlight?.(item.id);
  };
  const move = (offset: number) => {
    if (filtered.length > 0) moveTo((selected + offset + filtered.length) % filtered.length);
  };
  // Short panels give up the blank rows before they give up results.
  const spacious = height >= 10;
  useKeyLayer("palette", {
    active,
    modal: true,
    typing: true,
    bindings: {
      "palette.close": onClose,
      "palette.choose": choose,
      "palette.up": () => move(-1),
      "palette.down": () => move(1),
    },
  });
  return (
    <Stack width="100%" height="100%" flexDirection="column">
      {spacious ? <Stack height={1} flexShrink={0} /> : null}
      <FormInput
        id="command-palette-input"
        focused={active}
        width="100%"
        value={query}
        placeholder={
          placeholder ??
          t`Search ${face === "attenna" ? t("chats") : t("threads and projects")}, or > for commands`
        }
        onInput={(value) => {
          setQuery(value);
          setCursor(0);
          const normalized = parseQuery(value).commandsOnly ? "" : value.trim().slice(0, 200);
          if (searchDebounceMs === 0 || normalized.length < 2) onSearchQueryChange?.(normalized);
        }}
      />
      {spacious ? <Stack height={1} flexShrink={0} /> : null}
      <ListView
        items={listed}
        selected={listedSelection}
        // The first row brings its heading into view with it.
        scrollAnchor={selected === 0 ? 0 : listedSelection}
        {...(listed.length === filtered.length
          ? {}
          : { rowHeight: (row: ListedRow) => ("heading" in row && row.spaced ? 2 : 1) })}
        height={Math.max(1, height - (spacious ? 5 : 2))}
        showCounter={false}
        itemKey={(row) => ("item" in row ? row.item.id : `heading:${row.heading}`)}
        itemId={(row) =>
          "item" in row
            ? `command-palette-${row.item.id}`
            : `command-palette-heading-${row.heading}`
        }
        empty={
          <EmptyState
            title={t("No matches.")}
            description={search ? t("Esc closes. > filters to commands.") : t("Esc closes.")}
          />
        }
        onActivate={(row) => {
          if (!("item" in row)) return;
          setCursor(row.index);
          onChoose(row.item.id, query);
        }}
        renderItem={(row) =>
          "heading" in row ? (
            <Stack paddingTop={row.spaced ? 1 : 0} paddingLeft={2} flexShrink={0}>
              <Text height={1} tone="accent" strong wrapMode="none" truncate selectable={false}>
                {row.heading}
              </Text>
            </Stack>
          ) : (
            <SelectionRow
              selected={row.index === selected}
              active={active}
              current={row.item.current ?? false}
              label={row.item.label}
              detail={row.item.detail}
              trailing={
                row.item.shortcut ? (
                  <Text height={1} flexShrink={0} tone="muted" wrapMode="none">
                    {` ${row.item.shortcut} `}
                  </Text>
                ) : undefined
              }
            />
          )
        }
      />
      {spacious ? <Stack height={1} flexShrink={0} /> : null}
      <Text height={1} flexShrink={0} tone="muted" wrapMode="none" truncate>
        {search?.failed
          ? t("Conversation search unavailable · local results shown")
          : searchPending || search?.loading
            ? t("Searching conversation output...")
            : (footer ?? t`${filtered.length === 0 ? 0 : selected + 1} of ${filtered.length}`)}
      </Text>
    </Stack>
  );
}
