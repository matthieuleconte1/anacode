import { Lexer, type MarkedToken, type Token, type Tokens } from "marked";
import stringWidth from "string-width";

import { wrapTerminalSpans } from "./textLayout.ts";
import { normalizeTerminalText } from "../features/chat/terminalText.ts";
import type { ThemeToken } from "./theme.ts";
import { diffSyntaxTokens, SYNTAX_TONES } from "./diffSyntax.ts";
import { SHELL_TONES, shellHighlightTokens } from "./shellHighlight.ts";
import { closedMermaidFence, mermaidDiagram } from "./mermaidDiagram.ts";
import { t } from "./language.ts";

export interface MarkdownSpan {
  readonly text: string;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly code?: boolean;
  readonly strikethrough?: boolean;
  readonly href?: string;
  /** Overrides the line's own color. */
  readonly tone?: ThemeToken;
}
export interface MarkdownLine {
  readonly text: string;
  readonly spans: readonly MarkdownSpan[];
  readonly tone: ThemeToken;
  readonly strong: boolean;
  /** Set on every line of a picture that stands on its own, the same object on each. */
  readonly picture?: { readonly href: string; readonly alt: string };
  /** One row of a framed block of code. Its text is the code alone. */
  readonly box?: CodeBox;
}

export interface CodeBox {
  /** Columns before the frame, and columns it takes with its sides. */
  readonly left: number;
  readonly columns: number;
  /** The first row, which names the language and offers the code, or the last one. */
  readonly top?: { readonly language: string; readonly code: string };
  readonly bottom?: true;
}

interface Page {
  readonly unicode: boolean;
  /** Attenna's page: air between blocks, open tables, framed code, and raised inline code. */
  readonly roomy: boolean;
}

/** Holds the edge of a raised word to it while lines wrap. It is a plain space afterwards. */
const EDGE = "\u00a0";
function raised(spans: readonly MarkdownSpan[], { roomy }: Page): readonly MarkdownSpan[] {
  if (!roomy) return spans;
  return spans.flatMap((span, index) =>
    span.code
      ? [
          ...(spans[index - 1]?.code ? [] : [{ text: EDGE, code: true }]),
          span,
          ...(spans[index + 1]?.code ? [] : [{ text: EDGE, code: true }]),
        ]
      : [span],
  );
}

function webUrl(text: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(text).protocol);
  } catch {
    return false;
  }
}

/** Detect before wrapping so every fragment retains the complete destination. */
function linkSpans(span: MarkdownSpan): MarkdownSpan[] {
  if (span.href) return [span];
  const result: MarkdownSpan[] = [];
  let offset = 0;
  for (const match of span.text.matchAll(/https?:\/\/[^\s<>"`]+/gu)) {
    let href = match[0].replace(/[.,;:!?]+$/u, "");
    while (href.endsWith(")") && href.split(")").length > href.split("(").length)
      href = href.slice(0, -1);
    href = href.replace(/[\]}]+$/u, "");
    if (!webUrl(href)) continue;
    if (match.index > offset) result.push({ ...span, text: span.text.slice(offset, match.index) });
    result.push({ ...span, text: href, href });
    offset = match.index + href.length;
  }
  if (offset < span.text.length) result.push({ ...span, text: span.text.slice(offset) });
  return result.length ? result : [span];
}

// No extensions are registered on this lexer; it emits the built-in token union.
const builtInTokens = (tokens: readonly Token[]) => tokens as readonly MarkedToken[];

type InlineStyle = Omit<MarkdownSpan, "text">;

function inline(tokens: readonly Token[], style: InlineStyle = {}): MarkdownSpan[] {
  return builtInTokens(tokens).flatMap((token): MarkdownSpan[] => {
    switch (token.type) {
      case "strong":
        return inline(token.tokens, { ...style, bold: true, tone: "markdownStrong" });
      case "em":
        return inline(token.tokens, { ...style, italic: true, tone: "markdownEmphasis" });
      case "del":
        return inline(token.tokens, { ...style, strikethrough: true });
      case "codespan":
        return linkSpans({ ...style, text: token.text, code: true });
      case "br":
        return [{ ...style, text: "\n" }];
      case "checkbox":
        return [{ ...style, text: token.checked ? "[x] " : "[ ] " }];
      case "link":
      case "image": {
        const href = webUrl(token.href) ? token.href : undefined;
        const label = inline(token.tokens, { ...style, ...(href ? { href } : {}) });
        if (token.type === "link" && token.text === token.href) return label;
        // Keep a readable destination alongside the label, including when no browser can open it.
        return [...label, { ...style, text: ` (${token.href})`, ...(href ? { href } : {}) }];
      }
      case "text":
        return token.tokens
          ? inline(token.tokens, style)
          : linkSpans({ ...style, text: token.text });
      case "escape":
        return [{ ...style, text: token.text }];
      default:
        return [{ ...style, text: token.raw }];
    }
  });
}

function physicalLines(spans: readonly MarkdownSpan[], width: number, words = true) {
  const paragraphs: MarkdownSpan[][] = [[]];
  for (const span of spans) {
    span.text.split("\n").forEach((text, index) => {
      if (index) paragraphs.push([]);
      if (text) paragraphs.at(-1)!.push({ ...span, text });
    });
  }
  return paragraphs.flatMap((paragraph) =>
    wrapTerminalSpans(paragraph, width, words).map((spans) =>
      spans.map((span) => (span.code && span.text === EDGE ? { ...span, text: " " } : span)),
    ),
  );
}

function line(
  spans: readonly MarkdownSpan[],
  tone: ThemeToken = "text",
  strong = false,
): MarkdownLine {
  return { text: spans.map((span) => span.text).join(""), spans, tone, strong };
}

function prefixLines(
  lines: readonly MarkdownLine[],
  first: string,
  rest = first,
  tone?: ThemeToken,
  prefixTone?: ThemeToken,
) {
  return lines.map((current, index) => {
    if (current.box)
      return { ...current, box: { ...current.box, left: current.box.left + stringWidth(rest) } };
    return line(
      [
        { text: index === 0 ? first : rest, ...(prefixTone ? { tone: prefixTone } : {}) },
        ...current.spans,
      ],
      tone ?? current.tone,
      current.strong,
    );
  });
}

const SHELLS = new Set(["sh", "bash", "zsh", "shell", "console", "fish"]);

/** Highlighted code. Each source line is colored alone, then wrapped. */
function codeLines(code: string, language: string, width: number, roomy: boolean): MarkdownLine[] {
  const name = language.trim().toLowerCase();
  const path = `.${LANGUAGE_EXTENSIONS[name] ?? language.trim()}`;
  return code.split("\n").flatMap((source) => {
    const spans =
      roomy && SHELLS.has(name) && !source.trimStart().startsWith("#")
        ? shellHighlightTokens(source).flatMap(({ text, kind }) =>
            linkSpans({ text, ...(kind === "plain" ? {} : { tone: SHELL_TONES[kind] }) }),
          )
        : diffSyntaxTokens(source, path).flatMap((token) =>
            linkSpans({ text: token.text, tone: SYNTAX_TONES[token.kind] }),
          );
    return wrapTerminalSpans(spans, width, false).map((part) => line(part));
  });
}

/** Two sides, and a space inside each. */
const FRAME = 4;
const SMALLEST_FRAME = 28;
function framedCode(code: string, language: string, width: number): MarkdownLine[] {
  const inside = codeLines(code, language, width - FRAME, true);
  const widest = Math.max(...inside.map(({ text }) => stringWidth(text)));
  const box = { left: 0, columns: Math.min(width, Math.max(SMALLEST_FRAME, widest + FRAME)) };
  return [
    { ...line([]), box: { ...box, top: { language: language.trim().split(/\s/u)[0]!, code } } },
    ...inside.map((current) => ({ ...current, box })),
    { ...line([]), box: { ...box, bottom: true } },
  ];
}

const LANGUAGE_EXTENSIONS: Readonly<Record<string, string>> = {
  typescript: "ts",
  javascript: "js",
  python: "py",
  ruby: "rb",
  rust: "rs",
  golang: "go",
  kotlin: "kt",
  csharp: "cs",
  "c++": "cpp",
  shell: "sh",
  console: "sh",
};

/** Columns between two columns of an open table: at least, and when there is room. */
const GAP = { least: 3, most: 10 };

function tableLines(table: Tokens.Table, width: number, page: Page): MarkdownLine[] {
  const rows = [table.header, ...table.rows].map((row, index) =>
    row.map((cell) => raised(inline(cell.tokens, index === 0 ? { bold: true } : {}), page)),
  );
  const { unicode, roomy } = page;
  const columnCount = table.header.length;
  const available = width - 3 * (columnCount - 1);
  if (available < columnCount) {
    // Stack cells on very narrow terminals rather than clipping columns or their contents.
    if (!table.rows.length)
      return table.header.flatMap((cell) =>
        physicalLines(inline(cell.tokens, { bold: true }), width).map((spans) => line(spans)),
      );
    return table.rows.flatMap((row) =>
      row.flatMap((cell, index) =>
        physicalLines(
          [
            ...inline(table.header[index]!.tokens, { bold: true }),
            { text: ": " },
            ...inline(cell.tokens),
          ],
          width,
        ).map((spans) => line(spans)),
      ),
    );
  }
  const desired = table.header.map((_, index) =>
    Math.max(1, ...rows.map((row) => stringWidth(row[index]!.map((span) => span.text).join("")))),
  );
  const widths = desired.map((size) => Math.min(size, Math.floor(available / columnCount)));
  let remaining = available - widths.reduce((sum, size) => sum + size, 0);
  widths.forEach((size, index) => {
    const extra = Math.min(remaining, desired[index]! - size);
    widths[index] = size + extra;
    remaining -= extra;
  });
  const spare = Math.floor(remaining / Math.max(1, columnCount - 1));
  const between = roomy
    ? " ".repeat(GAP.least + Math.min(GAP.most - GAP.least, spare))
    : unicode
      ? " │ "
      : " | ";
  const across = widths.reduce((sum, size) => sum + size, 0) + between.length * (columnCount - 1);
  const result: MarkdownLine[] = [];
  rows.forEach((row, rowIndex) => {
    const cells = row.map((spans, index) => physicalLines(spans, widths[index]!));
    const height = Math.max(...cells.map((cell) => cell.length));
    for (let rowLine = 0; rowLine < height; rowLine++) {
      const spans = cells.flatMap((cell, index) => {
        const content = cell[rowLine] ?? [];
        const padding = widths[index]! - stringWidth(content.map((span) => span.text).join(""));
        const align = table.align[index];
        const left = align === "right" ? padding : align === "center" ? Math.floor(padding / 2) : 0;
        return [
          ...(index ? [{ text: between }] : []),
          { text: " ".repeat(left) },
          ...content,
          { text: " ".repeat(padding - left) },
        ];
      });
      result.push(line(spans));
    }
    if (roomy) {
      if (rowIndex < rows.length - 1)
        result.push(
          line(
            [{ text: (unicode ? "─" : "-").repeat(across) }],
            rowIndex === 0 ? "border" : "borderSubtle",
          ),
        );
    } else if (rowIndex === 0)
      result.push(
        line(
          [
            {
              text: unicode
                ? widths.map((size) => "─".repeat(size)).join("─┼─")
                : widths.map((size) => "-".repeat(size)).join("-+-"),
            },
          ],
          "muted",
        ),
      );
  });
  return result;
}

/** The pictures of a paragraph that has nothing else in it. */
function onlyImages(tokens: readonly Token[] | undefined): readonly Tokens.Image[] | null {
  const images: Tokens.Image[] = [];
  for (const token of builtInTokens(tokens ?? [])) {
    if (token.type === "image") images.push(token);
    else if (token.type !== "br" && token.raw.trim() !== "") return null;
  }
  return images.length > 0 ? images : null;
}

const SPACED = new Set(["heading", "paragraph", "code", "blockquote", "list", "table", "hr"]);

function blocks(tokens: readonly Token[], width: number, page: Page): MarkdownLine[] {
  const { unicode, roomy } = page;
  const result: MarkdownLine[] = [];
  let previousRaw = "";
  let taskMarker: MarkdownSpan[] = [];
  const append = (
    spans: readonly MarkdownSpan[],
    tone: ThemeToken = "text",
    strong = false,
    words = true,
  ) => {
    result.push(
      ...physicalLines(raised(spans, page), width, words).map((spans) => line(spans, tone, strong)),
    );
  };
  for (const token of builtInTokens(tokens)) {
    // One empty line between blocks, however the source spaced them.
    if (
      roomy &&
      result.length > 0 &&
      SPACED.has(token.type) &&
      result.at(-1)!.text + (result.at(-1)!.box ? "x" : "") !== ""
    )
      result.push(line([]));
    switch (token.type) {
      case "space": {
        if (roomy) break;
        const count =
          token.raw.split("\n").length - 1 - (result.length && !previousRaw.endsWith("\n") ? 1 : 0);
        for (let index = 0; index < count; index++) result.push(line([]));
        break;
      }
      case "heading":
        append(inline(token.tokens), "markdownHeading", true);
        break;
      case "paragraph":
      case "text": {
        const pictures = taskMarker.length === 0 ? onlyImages(token.tokens) : null;
        if (pictures) {
          for (const token of pictures) {
            const picture = { href: token.href, alt: token.text };
            result.push(
              ...physicalLines(inline([token]), width).map((spans) => ({
                ...line(spans),
                picture,
              })),
            );
          }
          break;
        }
        append([...taskMarker, ...(token.tokens ? inline(token.tokens) : [{ text: token.text }])]);
        taskMarker = [];
        break;
      }
      case "code":
        if (token.lang?.trim().toLowerCase() === "mermaid" && closedMermaidFence(token.raw)) {
          const diagram = mermaidDiagram(token.text, unicode);
          if ("lines" in diagram && diagram.columns <= width) {
            append([{ text: "Mermaid" }], "muted", true);
            result.push(...diagram.lines.map((text) => line([{ text }])));
            break;
          }
          const reason =
            "reason" in diagram
              ? diagram.reason
              : t`widen to ${diagram.columns} columns to view diagram; showing source`;
          append([{ text: `Mermaid · ${reason}` }], "muted", true);
        }
        result.push(
          ...(roomy && width >= SMALLEST_FRAME
            ? framedCode(token.text, token.lang ?? "", width)
            : codeLines(token.text, token.lang ?? "", width, roomy)),
        );
        break;
      case "blockquote":
        result.push(
          ...prefixLines(
            blocks(token.tokens, Math.max(1, width - 2), page),
            width > 1 ? (unicode ? "│ " : "| ") : "",
            undefined,
            "markdownQuote",
          ),
        );
        break;
      case "list":
        const lastMark = token.ordered
          ? `${Number(token.start) + token.items.length - 1}. `.length
          : 2;
        const items = token.items.map((item, index) => {
          const mark = token.ordered ? `${Number(token.start) + index}. ` : unicode ? "• " : "* ";
          const prefix = roomy ? ` ${mark.padStart(lastMark)} ` : mark;
          const visiblePrefix = stringWidth(prefix) < width ? prefix : "";
          const content = blocks(
            item.tokens,
            Math.max(1, width - stringWidth(visiblePrefix)),
            page,
          );
          return prefixLines(
            content,
            visiblePrefix,
            " ".repeat(stringWidth(visiblePrefix)),
            undefined,
            "markdownListItem",
          );
        });
        // Points of several lines would run into each other.
        const airy = roomy && items.some((lines) => lines.length > 1);
        for (const [index, lines] of items.entries())
          result.push(...(airy && index > 0 ? [line([])] : []), ...lines);
        break;
      case "checkbox":
        taskMarker = inline([token]);
        break;
      case "table":
        result.push(...tableLines(token, width, page));
        break;
      case "hr":
        append(
          [{ text: (unicode ? "─" : "-").repeat(roomy ? width : Math.min(40, width)) }],
          roomy ? "borderSubtle" : "muted",
        );
        break;
      case "def":
        break;
      default:
        append([{ text: token.raw }]);
    }
    previousRaw = token.raw;
  }
  if (taskMarker.length) append(taskMarker);
  return result;
}

/** Keeps both display modes in history's physical-line coordinate system. */
export function markdownLines(
  source: string,
  width: number,
  renderMarkdown = true,
  unicode = true,
  roomy = false,
): MarkdownLine[] {
  const columns = Number.isFinite(width) ? Math.max(1, Math.floor(width)) : 1;
  const text = normalizeTerminalText(source);
  if (!renderMarkdown) {
    return text
      .split("\n")
      .flatMap((text) =>
        wrapTerminalSpans(linkSpans({ text }), columns, false).map((spans) => line(spans)),
      );
  }
  const trailing = /\n+$/u.exec(text)?.[0].length ?? 0;
  const result = blocks(Lexer.lex(text.replace(/\n+$/u, "")), columns, { unicode, roomy });
  if (!result.length) result.push(line([]));
  for (let index = 0; index < (roomy ? 0 : trailing); index++) result.push(line([]));
  return result;
}
