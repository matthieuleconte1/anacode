import stringWidth from "string-width";
import { useState } from "react";
import { useUi } from "./context.tsx";
import { t } from "./language.ts";
import type { CodeBox } from "./markdownLines.ts";
import { Stack, Text } from "./primitives.tsx";
import { truncateEnd } from "./textLayout.ts";

/** The first or last row of a frame around code. The first one offers to copy it. */
export function CodeEdge({
  box: { columns, top },
  indent,
  onCopy,
}: {
  readonly box: CodeBox;
  readonly indent: number;
  readonly onCopy?: ((code: string) => void) | undefined;
}) {
  const { capabilities } = useUi();
  const [hovered, setHovered] = useState(false);
  const [corners, across] = capabilities.unicode
    ? (["╭╮╰╯", "─"] as const)
    : (["++++", "-"] as const);
  const line = { height: 1, flexShrink: 0, wrapMode: "none", selectable: false } as const;
  const copy = top && onCopy ? ` ${t("Copy")} ` : "";
  const name = top?.language
    ? ` ${truncateEnd(top.language, Math.max(1, columns - copy.length - 8), capabilities.unicode)} `
    : "";
  const rest = Math.max(0, columns - 4 - stringWidth(name) - stringWidth(copy));
  return (
    <Stack height={1} width="100%" flexShrink={0} flexDirection="row" paddingLeft={indent}>
      <Text key="start" {...line} tone="border">
        {corners[top ? 0 : 2]! + across}
      </Text>
      {name ? (
        <Text key="name" {...line} tone="muted">
          {name}
        </Text>
      ) : null}
      <Text key="rule" {...line} tone="border">
        {across.repeat(rest)}
      </Text>
      {copy ? (
        <Text
          key="copy"
          {...line}
          tone={hovered ? "accent" : "muted"}
          onMouseOver={() => setHovered(true)}
          onMouseOut={() => setHovered(false)}
          onMouseDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            onCopy!(top!.code);
          }}
        >
          {copy}
        </Text>
      ) : null}
      <Text key="end" {...line} tone="border">
        {across + corners[top ? 1 : 3]!}
      </Text>
    </Stack>
  );
}

/** The side of the frame on a row of code. */
export function CodeSide({
  left,
  closes = false,
}: {
  readonly left: number;
  readonly closes?: boolean;
}) {
  const { capabilities } = useUi();
  const side = capabilities.unicode ? "│" : "|";
  return (
    <Text height={1} flexShrink={0} wrapMode="none" selectable={false} tone="border">
      {closes ? ` ${side}` : `${" ".repeat(left)}${side} `}
    </Text>
  );
}
