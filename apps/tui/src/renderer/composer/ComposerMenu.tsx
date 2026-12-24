import stringWidth from "string-width";
import { useThemeColor, useUi } from "../../ui/context.tsx";
import { FormInput } from "../../ui/FormField.tsx";
import { ListView } from "../../ui/ListView.tsx";
import { barBorderCharacters, Panel } from "../../ui/Panel.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { SelectionRow } from "../../ui/SelectionRow.tsx";
import { inlineTerminalText } from "../../ui/textLayout.ts";
import { t } from "../../ui/language.ts";

export interface ComposerMenuRow {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  /** The choice in effect. */
  readonly current?: boolean;
}

/** Rows the list may show, as in opencode's own menu. */
const MAX_ROWS = 10;
const MAX_LABEL_WIDTH = 22;

/** The list above the message box. What is typed after `/` or `@` filters it; the rest have a search. */
export function ComposerMenu({
  menu,
  title,
  rows,
  selected,
  bottom,
  room,
  active,
  query,
  onQuery,
  onChoose,
  status,
  statusFailed,
  empty,
}: {
  readonly menu: string;
  readonly title: string;
  readonly rows: readonly ComposerMenuRow[];
  readonly selected: number;
  readonly bottom: number;
  /** Free rows above the message box. */
  readonly room: number;
  readonly active: boolean;
  readonly query: string;
  readonly onQuery: (value: string) => void;
  readonly onChoose: (index: number) => void;
  /** Said under the list, when there is something to say. */
  readonly status: string;
  readonly statusFailed: boolean;
  readonly empty: string;
}) {
  const { capabilities } = useUi();
  const surface = useThemeColor("panel");
  const edge = useThemeColor("border");
  const searchable = menu !== "skills" && menu !== "files" && menu !== "shell";
  const labels = rows.map((row) => inlineTerminalText(row.label));
  const labelWidth = rows.some((row) => row.detail)
    ? Math.min(MAX_LABEL_WIDTH, Math.max(0, ...labels.map((label) => stringWidth(label))))
    : 0;
  const chrome = (searchable ? 1 : 0) + (status ? 1 : 0) + (capabilities.color ? 0 : 2);
  const count = Math.max(1, Math.min(MAX_ROWS, rows.length, Math.max(1, room - chrome)));
  const content = (
    <>
      {searchable ? (
        <Stack height={1} flexShrink={0} paddingLeft={2}>
          <FormInput
            id="composer-filter"
            width="100%"
            focused={active}
            value={query}
            placeholder={t`Search ${title.toLocaleLowerCase()}`}
            onInput={onQuery}
          />
        </Stack>
      ) : null}
      <ListView
        items={rows}
        selected={selected}
        height={count}
        showCounter={false}
        itemKey={(row) => row.id}
        empty={
          <Text tone="muted" height={1} wrapMode="none" truncate>
            {`  ${empty}`}
          </Text>
        }
        onActivate={(_row, index) => onChoose(index)}
        renderItem={(row, index) => (
          <SelectionRow
            label={
              labels[index]! + " ".repeat(Math.max(0, labelWidth - stringWidth(labels[index]!)))
            }
            {...(row.detail ? { detail: row.detail } : {})}
            current={row.current ?? false}
            selected={index === selected}
          />
        )}
      />
      {status ? (
        <Text
          height={1}
          flexShrink={0}
          tone={statusFailed ? "danger" : "muted"}
          wrapMode="none"
          truncate
        >
          {`  ${status}`}
        </Text>
      ) : null}
    </>
  );
  const place = {
    id: "composer-dropdown",
    position: "absolute",
    bottom,
    left: 0,
    zIndex: 20,
    width: "100%",
    height: count + chrome,
    flexDirection: "column",
  } as const;
  if (!capabilities.color)
    return (
      <Panel {...place} title={title} borderTone="borderFocused" paddingX={0}>
        {content}
      </Panel>
    );
  return (
    <Stack
      {...place}
      {...(capabilities.unicode
        ? {
            border: ["left"] as const,
            customBorderChars: barBorderCharacters,
            ...(edge ? { borderColor: edge } : {}),
          }
        : {})}
    >
      <Stack
        flexDirection="column"
        width="100%"
        height="100%"
        {...(surface ? { backgroundColor: surface } : {})}
      >
        {content}
      </Stack>
    </Stack>
  );
}
