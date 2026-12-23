import type { ConversationLine, ConversationMark } from "./conversationLines.ts";
import { TextAttributes } from "@opentui/core";
import { useUi } from "./context.tsx";
import { Stack, Text } from "./primitives.tsx";
import { useSpinner } from "./ThreadActivityIndicator.tsx";
import { SHELL_TONES, shellHighlightTokens } from "./shellHighlight.ts";
import { CodeEdge, CodeSide } from "./CodeEdge.tsx";
import type { ThemeToken } from "./theme.ts";
import { outputLinkAtColumn, registerOutputLine } from "./outputMouseLinks.ts";
import { textMatches } from "./textSearch.ts";

export function ConversationText({
  line,
  search = "",
  selection,
  onToggleToolGroup,
  onOpenLinkMenu,
  onContextMenu,
  onCopyCode,
}: {
  readonly line: ConversationLine;
  readonly search?: string;
  readonly selection?:
    | { readonly start: number; readonly end: number; readonly cursor?: boolean }
    | undefined;
  readonly onToggleToolGroup?: (id: string) => void;
  readonly onOpenLinkMenu?:
    | ((href: string, position: { x: number; y: number }) => void)
    | undefined;
  /** Right-click anywhere on the line except a link, which opens the link menu instead. */
  readonly onContextMenu?: ((position: { x: number; y: number }) => void) | undefined;
  readonly onCopyCode?: ((code: string) => void) | undefined;
}) {
  const { capabilities, theme, face } = useUi();
  const matches = selection ? [selection] : textMatches(line.text, search);
  const highlight = (text: string, start: number) => {
    const parts = [];
    let cursor = 0;
    for (const match of matches) {
      const from = Math.max(0, match.start - start);
      const to = Math.min(text.length, Math.max(match.start + 1, match.end) - start);
      if (from >= to) continue;
      parts.push(text.slice(cursor, from));
      parts.push(
        <span
          key={from}
          attributes={
            selection && capabilities.color
              ? TextAttributes.BOLD
              : TextAttributes.INVERSE | TextAttributes.BOLD
          }
          {...(selection && capabilities.color
            ? {
                fg: theme.panel,
                bg: selection.cursor ? theme.text : theme.accent,
              }
            : {})}
        >
          {text.slice(from, to)}
        </span>,
      );
      cursor = to;
    }
    parts.push(text.slice(cursor));
    return parts;
  };
  let offset = 0;
  const color = (token: ThemeToken | undefined) =>
    token && capabilities.color ? theme[token] : undefined;
  const backgroundColor = color(line.surface);
  const barColor = color(line.bar);
  // Without color a raised block has no surface, so its edge is all that sets it apart.
  const bar = line.bar ? (capabilities.unicode ? "┃" : "|") : "";
  // The cursor of an empty row sits beside the bar, not on it.
  const indent =
    (line.indent ?? (line.bar && !line.text ? 1 : 0)) - (line.bubble ? line.bubble.left : 0);
  const paint = (from: string | undefined, to?: string | undefined) => ({
    ...(from ? { fg: from } : {}),
    ...(to ? { bg: to } : {}),
  });
  const { bubble, box } = line;
  if (box?.top || box?.bottom)
    return <CodeEdge box={box} indent={indent + box.left} onCopy={onCopyCode} />;
  // Half rows round a bubble off where cells can be painted.
  if (bubble?.edge)
    return (
      <Stack height={1} flexShrink={0} width="100%" paddingLeft={bubble.left}>
        <text height={1} wrapMode="none" selectable={false} {...paint(backgroundColor)}>
          {(bubble.edge === "top" ? "▄" : "▀").repeat(
            capabilities.unicode && capabilities.color ? bubble.width : 0,
          )}
        </text>
      </Stack>
    );
  return (
    <Stack
      height={1}
      flexShrink={0}
      width={bubble?.width ?? "100%"}
      marginLeft={bubble?.left ?? 0}
      flexDirection="row"
      onMouseDown={(event) => {
        if (event.button === 0 && line.toolGroupId && onToggleToolGroup) {
          onToggleToolGroup(line.toolGroupId);
        } else if (event.button === 2 && onContextMenu) {
          event.preventDefault();
          event.stopPropagation();
          onContextMenu({ x: event.x, y: event.y });
        }
      }}
      {...(backgroundColor ? { backgroundColor } : {})}
    >
      {indent > 0 ? (
        <Stack width={indent} height={1} flexShrink={0} flexDirection="row">
          <text
            width={1}
            height={1}
            flexShrink={0}
            selectable={false}
            wrapMode="none"
            {...paint(barColor)}
          >
            {bar}
          </text>
          {line.mark ? <Mark mark={line.mark} width={indent - 1} /> : null}
        </Stack>
      ) : bar ? (
        <text position="absolute" left={0} selectable={false} {...paint(barColor)}>
          {bar}
        </text>
      ) : null}
      {box ? <CodeSide left={box.left} /> : null}
      <Text
        {...(box ? { width: box.columns - 4, flexShrink: 0 } : {})}
        onMouseDown={(event) => {
          if (event.button !== 2 || !onOpenLinkMenu || !event.currentTarget) return;
          const href = outputLinkAtColumn(line, event.x - event.currentTarget.screenX);
          if (!href) return;
          event.preventDefault();
          event.stopPropagation();
          onOpenLinkMenu(href, { x: event.x, y: event.y });
        }}
        ref={(renderable) => {
          if (renderable) registerOutputLine(renderable, line);
        }}
        height={1}
        wrapMode="none"
        tone={line.tone}
        strong={line.strong}
      >
        {line.spans?.length
          ? line.spans.map((span) => {
              const key = String(offset);
              offset += span.text.length;
              const attributes =
                (span.bold ? TextAttributes.BOLD : 0) |
                (span.italic ? TextAttributes.ITALIC : 0) |
                (span.strikethrough ? TextAttributes.STRIKETHROUGH : 0) |
                (span.href ? TextAttributes.UNDERLINE : 0);
              return (
                <span
                  key={key}
                  attributes={attributes}
                  {...(span.code && face === "attenna" && capabilities.color
                    ? { bg: theme.element }
                    : {})}
                  {...paint(
                    color(
                      span.href
                        ? "markdownLink"
                        : span.code
                          ? "markdownCode"
                          : // Muted text, such as a quote or a thought, keeps one voice throughout.
                            line.tone === "text" || !span.tone?.startsWith("markdown")
                            ? span.tone
                            : undefined,
                    ),
                  )}
                >
                  {highlight(span.text, offset - span.text.length)}
                </span>
              );
            })
          : line.shell
            ? shellHighlightTokens(line.text).map((token) => {
                const key = `${offset}:${token.text}`;
                offset += token.text.length;
                const tokenColor =
                  capabilities.color && token.kind !== "plain"
                    ? theme[SHELL_TONES[token.kind]]
                    : null;
                return (
                  <span key={key} {...(tokenColor ? { fg: tokenColor } : {})}>
                    {highlight(token.text, offset - token.text.length)}
                  </span>
                );
              })
            : highlight(line.text || (selection ? " " : ""), 0)}
      </Text>
      {box ? <CodeSide left={0} closes /> : null}
    </Stack>
  );
}

/** Sits against the text, with one column between them. */
function Mark({ mark, width }: { readonly mark: ConversationMark; readonly width: number }) {
  return (
    <Stack width={width} height={1} flexShrink={0} flexDirection="row" paddingRight={1}>
      <Stack flexGrow={1} />
      {mark.spin ? (
        <Spinner />
      ) : (
        <Text tone={mark.tone} height={1} flexShrink={0} selectable={false} wrapMode="none">
          {mark.text}
        </Text>
      )}
    </Stack>
  );
}

function Spinner() {
  const frame = useSpinner();
  return (
    <Text tone="accent" height={1} flexShrink={0} selectable={false} wrapMode="none">
      {frame}
    </Text>
  );
}
