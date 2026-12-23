import type { MessageId } from "@t3tools/contracts";
import type {
  TimelineActivityRow,
  TimelineChangesRow,
  TimelineMessageRow,
  TimelineRow,
  TimelineTurnRow,
} from "../features/chat/timeline.ts";
import { normalizeTerminalText } from "../features/chat/terminalText.ts";
import {
  countExploration,
  describeSteps,
  EXPLORATION,
  foldsWhenCompact,
  summarizeCalls,
  TOOL_MARKS,
  type ToolGroup,
} from "../features/chat/toolPresentation.ts";
import {
  imageCells,
  markdownImage,
  type ImageSize,
  type TranscriptImage,
} from "../features/chat/transcriptImages.ts";
import { answerFiles, type AnswerFile } from "../features/chat/answerFiles.ts";
import { parseDiffRows } from "./diffRows.ts";
import { diffSyntaxTokens, SYNTAX_TONES } from "./diffSyntax.ts";
import stringWidth from "string-width";
import type { ThemeToken } from "./theme.ts";
import { formatTurnDuration } from "./turnTimingFormat.ts";
import { inlineTerminalText, wrapTerminalLines, wrapTerminalWords } from "./textLayout.ts";
import {
  markdownLines,
  type CodeBox,
  type MarkdownLine,
  type MarkdownSpan,
} from "./markdownLines.ts";
import { language, t } from "./language.ts";

export interface ConversationLine {
  readonly id: string;
  readonly line: number;
  /** What selection, search, and copy work on. Decorations around it are never part of it. */
  readonly text: string;
  readonly tone: ThemeToken;
  readonly strong: boolean;
  readonly shell?: boolean;
  /** Set on every line of a user's prompt. */
  readonly highlight?: boolean;
  readonly spans?: readonly MarkdownSpan[];
  /** Clicking the line opens or closes this block. */
  readonly toolGroupId?: string;
  /** Columns before the text. */
  readonly indent?: number;
  /** A vertical bar in the first column. */
  readonly bar?: ThemeToken;
  /** What the line is painted on, edge to edge. */
  readonly surface?: ThemeToken;
  /** A symbol just before the text, inside the indent. */
  readonly mark?: ConversationMark;
  /** One blank row of the space kept for a picture. */
  readonly image?: {
    readonly of: TranscriptImage;
    readonly row: number;
    readonly rows: number;
    readonly columns: number;
  };
  /** Paints the surface over these columns only, for a message that is a bubble. */
  readonly bubble?: {
    readonly left: number;
    readonly width: number;
    /** A half row that rounds the bubble off. */
    readonly edge?: "top" | "bottom";
  };
  /** One row of a framed block of code. */
  readonly box?: CodeBox;
  /** One row of a card for a file the answer made. */
  readonly file?: { readonly of: AnswerFile; readonly row: number };
  /** The buttons under a finished answer, by the message they act on. */
  readonly answer?: { readonly messageId: MessageId };
  /** Pictures that take this line's place, or follow it, once they are loaded. */
  readonly wants?: readonly TranscriptImage[];
}

export interface ConversationMark {
  readonly text: string;
  readonly tone: ThemeToken;
  /** The call is still running, so a spinner replaces the symbol. */
  readonly spin?: boolean;
}

export interface ConversationContext {
  /** Where the agent works. Paths under it are shown relative to it. */
  readonly cwd?: string | null | undefined;
  /** Output and diffs fetched so far, by item. */
  readonly details?: ReadonlyMap<string, string | null> | undefined;
  /** Pictures whose size is known. Null could not be loaded. Absent when none can be drawn. */
  readonly images?: ReadonlyMap<string, ImageSize | null> | undefined;
  /** How much taller than wide a cell is. */
  readonly cellAspect?: number | undefined;
  /** Folds every finished call between two messages into one line, instead of showing its output. */
  readonly compact?: boolean | undefined;
  /** Attenna's way of telling it: a bubble, one sentence for the work, and what came out of it. */
  readonly plain?: { readonly exists?: (path: string) => boolean } | undefined;
  /** What to call the model that ran a turn. */
  readonly modelName?: ((instanceId: string, model: string) => string) | undefined;
}

/** Output lines a command shows before it has to be opened. */
const OUTPUT_PREVIEW = 10;
const DIFF_PREVIEW = 16;
/** Opening one call never lays out more than this, however much it printed. */
const DETAIL_LIMIT = 2_000;

/** Calls whose output is worth showing without being asked. */
export const showsOutput = (group: ToolGroup | undefined) =>
  group === "command" || group === "edit";

type Draft = Omit<ConversationLine, "id" | "line">;
interface Options {
  readonly width: number;
  readonly expanded: boolean;
  readonly renderMarkdown: boolean;
  readonly unicode: boolean;
  readonly context: ConversationContext;
}

const isFailure = (row: TimelineActivityRow) =>
  row.kind === "error" ||
  row.activityTone === "error" ||
  row.status === "failed" ||
  row.status === "declined";

export function conversationLines(
  rows: readonly TimelineRow[],
  width: number,
  expanded: boolean,
  expandedGroups: ReadonlyMap<string, boolean> = new Map(),
  renderMarkdown = true,
  unicode = true,
  context: ConversationContext = {},
): readonly ConversationLine[] {
  const options: Options = { width, expanded, renderMarkdown, unicode, context };
  const result: ConversationLine[] = [];
  let previous: { readonly compact: boolean; readonly id: string; readonly lines: number } | null =
    null;
  const push = (id: string, lines: readonly ConversationLine[], compact: boolean) => {
    if (lines.length === 0) return;
    if (previous && !(previous.compact && compact)) spacer(previous.id, previous.lines);
    result.push(...lines);
    previous = { compact, id, lines: lines.length };
  };
  const spacer = (id: string, line: number) =>
    result.push({ id, line, text: "", tone: "text", strong: false });
  const pushRow = (row: TimelineRow, open: boolean) => {
    const lines = renderRow(row, { ...options, expanded: open });
    push(
      row.id,
      lines,
      lines.length > 0 &&
        lines.every((line) => line.surface === undefined && !line.bar) &&
        isCompact(row),
    );
  };
  const openRow = (row: TimelineRow) => expandedGroups.get(`row:${row.id}`) ?? expanded;

  let pending: TimelineActivityRow[] = [];
  const flushCompact = () => {
    const calls = pending.filter((row) => row.tool);
    const first = calls[0];
    const id = first ? `tools:${first.id}` : "";
    if (!first || (expanded && !expandedGroups.has(id)))
      for (const row of pending) pushRow(row, openRow(row));
    else {
      const open = expandedGroups.get(id) ?? expanded;
      const running = calls.filter((row) => row.status === "inProgress");
      const done = calls.filter((row) => row.status !== "inProgress");
      const failed = done.filter(isFailure).length;
      const heading: Draft[] = [];
      if (context.plain) {
        // What runs right now is told under the message box.
        if (done.length > 0)
          heading.push({
            text: `${describeSteps(done.map((row) => ({ tool: row.tool!, files: row.files })))} ${unicode ? (open ? "⌄" : "›") : open ? "v" : ">"}`,
            tone: "muted",
            strong: false,
            indent: baseIndent(width),
          });
      } else if (done.length > 0) {
        const only = done.length === 1 && done[0]!.tool!.group !== "command" ? done[0]! : null;
        const text = only
          ? shortenPaths(inlineTerminalText(only.tool!.title), context.cwd)
          : summarizeCalls(done.map((row) => ({ group: row.tool!.group, files: row.files })));
        const commands = done.some((row) => row.tool!.group === "command");
        heading.push(
          ...inline(
            `${text}${failed > 0 ? ` (${done.length === 1 ? t("failed") : t`${failed} failed`})` : ""}`,
            {
              text: commands ? ">_" : TOOL_MARKS[done[0]!.tool!.group][unicode ? 0 : 1],
              tone: "muted",
            },
            "muted",
            options,
          ).slice(0, 1),
        );
      }
      // What is happening right now stays visible, on one line per call.
      if (!open && !context.plain)
        for (const row of running.slice(-3))
          heading.push(
            ...inline(
              shortenPaths(inlineTerminalText(row.tool!.title), context.cwd),
              { text: "", tone: "text", spin: true },
              "text",
              options,
            ).slice(0, 1),
          );
      push(
        id,
        heading.map((line, index) => ({ ...line, id, line: index, toolGroupId: id })),
        true,
      );
      if (open) for (const row of pending) pushRow(row, openRow(row));
    }
    pending = [];
  };
  const flush = () => {
    if (context.compact) return flushCompact();
    const calls = pending.filter((row) => row.tool);
    const first = calls[0];
    const id = first ? `tools:${first.id}` : "";
    if (calls.length >= 2 && (!expanded || expandedGroups.has(id))) {
      const open = expandedGroups.get(id) ?? expanded;
      const summary = countExploration(calls.map((row) => row.tool!.group));
      const mark = unicode ? "→" : ">";
      push(
        id,
        inline(t`Explored: ${summary}`, { text: mark, tone: "muted" }, "muted", options).map(
          (line, index) => ({ ...line, id, line: index, toolGroupId: id }),
        ),
        true,
      );
      if (open) for (const row of pending) pushRow(row, openRow(row));
    } else for (const row of pending) pushRow(row, openRow(row));
    pending = [];
  };
  let answer: TimelineMessageRow | null = null;
  let written: string[] = [];
  for (const row of rows) {
    if (context.plain) {
      if (row.source === "message" && row.kind === "user") {
        answer = null;
        written = [];
      } else if (row.source === "message" && row.kind === "assistant") answer = row;
      else if (row.source === "activity" && row.tool?.group === "edit" && !isFailure(row))
        written.push(...(row.files ?? []));
      else if (row.source === "checkpoint") continue;
      else if (row.source === "turn") {
        flush();
        const lines = answerLines(row, answer, written, options);
        push(row.id, lines, false);
        continue;
      }
    }
    // Thoughts and hidden bookkeeping can sit between lookups, but anything that did or said
    // something ends the run, and so does a lookup that failed or is still going.
    const folds =
      row.source === "activity" &&
      row.activityKind !== "proposed_plan" &&
      (context.compact
        ? row.tool
          ? foldsWhenCompact(row.tool.group)
          : !isFailure(row)
        : !isFailure(row) &&
          row.status !== "inProgress" &&
          (row.tool === undefined || EXPLORATION.has(row.tool.group)));
    if (!folds || (pending.length > 0 && pending[0]!.turnId !== row.turnId)) flush();
    if (folds) pending.push(row);
    else pushRow(row, openRow(row));
  }
  flush();
  // Read through a widened type: the assignments above happen in closures.
  const last = previous as { readonly id: string; readonly lines: number } | null;
  if (last) spacer(last.id, last.lines);
  return result;
}

/** One-line rows sit together; everything else gets air around it. */
const isCompact = (row: TimelineRow) =>
  row.source === "activity" && row.activityKind !== "proposed_plan";

// Wrapping and Markdown parsing are the costly steps. A row object only changes when its source does,
// so a streaming chunk re-renders one row no matter how long the thread is.
interface RenderedRow {
  readonly detail: string | null | undefined;
  readonly images: ConversationContext["images"];
  readonly lines: readonly ConversationLine[];
}
const renderedRows = new WeakMap<TimelineRow, Map<string, RenderedRow>>();

/** Counts actual row renders, so a test can prove cost tracks new content. */
export const conversationLineStats = { rowsRendered: 0 };

function renderRow(row: TimelineRow, options: Options): readonly ConversationLine[] {
  const { width, expanded, renderMarkdown, unicode, context } = options;
  const detail = row.source === "activity" ? context.details?.get(row.sourceId) : undefined;
  const name =
    row.source === "turn" ? (context.modelName?.(row.instanceId, row.model) ?? row.model) : "";
  const variant = `${language()}:${width}:${expanded}:${renderMarkdown}:${unicode}:${context.cwd ?? ""}:${context.plain !== undefined}:${name}:${context.cellAspect ?? ""}`;
  // Only the few messages with a picture are drawn again when one arrives.
  const images =
    row.source === "message" && (row.images || row.text.includes("!["))
      ? context.images
      : undefined;
  let variants = renderedRows.get(row);
  if (!variants) {
    variants = new Map();
    renderedRows.set(row, variants);
  }
  const known = variants.get(variant);
  if (known && known.detail === detail && known.images === images) return known.lines;
  conversationLineStats.rowsRendered += 1;
  const lines = draftRow(row, options, detail ?? undefined, name).map((line, index) => ({
    ...line,
    id: row.id,
    line: index,
  }));
  variants.set(variant, { detail, images, lines });
  return lines;
}

/** Text starts here, so replies line up with the prompt above them. Tiny terminals keep one column. */
const baseIndent = (width: number) => (width < 32 ? 1 : 3);
const textWidth = (width: number, indent: number) =>
  Math.max(1, width - indent - (width < 32 ? 0 : 1));

function inline(
  text: string,
  mark: ConversationMark,
  tone: ThemeToken,
  { width }: Options,
  shell = false,
): Draft[] {
  const indent = baseIndent(width) + 2;
  return wrapTerminalWords(text, textWidth(width, indent)).map((part, index) => ({
    text: part,
    tone,
    strong: false,
    indent,
    ...(shell ? { shell: true } : {}),
    ...(index === 0 ? { mark } : {}),
  }));
}

const blank = (line: Partial<Draft> = {}): Draft => ({
  text: "",
  tone: "text",
  strong: false,
  ...line,
});

function markdownDrafts(text: string, indent: number, options: Options): PictureDraft[] {
  return markdownLines(
    text,
    textWidth(options.width, indent),
    options.renderMarkdown,
    options.unicode,
    options.context.plain !== undefined,
  ).map((line) => ({ ...line, indent }));
}

/** The rows a loaded picture is drawn over. */
function pictureDrafts(of: TranscriptImage, indent: number, options: Options): Draft[] {
  const size = options.context.images?.get(of.key);
  if (!size) return [];
  const { columns, rows } = imageCells(
    size,
    textWidth(options.width, indent),
    options.context.cellAspect ?? 2,
  );
  return Array.from({ length: rows }, (_, row) =>
    blank({ indent, image: { of, row, rows, columns } }),
  );
}

type PictureDraft = Draft & { readonly picture?: MarkdownLine["picture"] };

/** Puts each picture in the place of the text that names it, which stays until it is loaded. */
function withPictures(lines: readonly PictureDraft[], indent: number, options: Options): Draft[] {
  let shown: MarkdownLine["picture"];
  return lines.flatMap(({ picture, ...line }): readonly Draft[] => {
    if (!picture || !options.context.images) return [line];
    if (picture === shown) return [];
    const of = markdownImage(picture.href, picture.alt, options.context.cwd);
    if (!of) return [line];
    const drafts = pictureDrafts(of, indent, options);
    if (drafts.length === 0) return [{ ...line, wants: [of] }];
    shown = picture;
    return drafts;
  });
}

/** Raised text with a colored edge, the shape of prompts, plans, and errors. */
function card(lines: readonly Draft[], bar: ThemeToken, extra: Partial<Draft> = {}): Draft[] {
  const frame = { bar, surface: "panel" as const, ...extra };
  return [blank(frame), ...lines.map((line) => ({ ...line, ...frame })), blank(frame)];
}

function draftRow(
  row: TimelineRow,
  options: Options,
  fetched: string | undefined,
  modelName: string,
): readonly Draft[] {
  const { width, context } = options;
  const indent = baseIndent(width);
  switch (row.source) {
    case "message": {
      const sent = (row.images ?? []).flatMap((image) => pictureDrafts(image, indent, options));
      const waiting = (row.images ?? []).filter((image) => !context.images?.get(image.key));
      const wants = context.images && waiting.length > 0 ? { wants: waiting } : {};
      if (row.kind === "assistant") {
        const said = [
          ...withPictures(markdownDrafts(row.text, indent, options), indent, options),
          ...sent,
        ];
        return context.plain && said[0]
          ? [
              { ...said[0], mark: { text: options.unicode ? "✦" : "*", tone: "secondary" } },
              ...said.slice(1),
            ]
          : said;
      }
      if (row.kind === "user" && context.plain) return bubble(row, options, wants);
      const lines = wrapTerminalWords(row.text, textWidth(width, indent)).map((text): Draft => ({
        text,
        tone: "text",
        strong: false,
        indent,
        ...wants,
      }));
      return row.kind === "user"
        ? card([...lines, ...sent], "secondary", { highlight: true })
        : lines;
    }
    case "turn":
      return turnFooter(row, modelName, options);
    case "checkpoint":
      return changesLines(row, options);
    case "activity":
      return activityLines(row, options, fetched);
  }
}

const FILE_CARD_ROWS = 4;

// Looking for the files on disk again on every streamed word would be waste, so it is done once.
const answered = new WeakMap<
  TimelineTurnRow,
  { readonly key: string; readonly lines: readonly ConversationLine[] }
>();

/** What closes an answer in Attenna: how it went if it went wrong, its files, and its buttons. */
function answerLines(
  row: TimelineTurnRow,
  answer: TimelineMessageRow | null,
  written: readonly string[],
  { width, context, unicode }: Options,
): readonly ConversationLine[] {
  const key = `${language()}:${width}:${unicode}:${answer?.id ?? ""}:${answer?.text.length ?? 0}:${written.length}:${context.cwd ?? ""}`;
  const known = answered.get(row);
  if (known?.key === key) return known.lines;
  const indent = baseIndent(width);
  const drafts: Draft[] = [];
  const problem =
    row.state === "interrupted"
      ? t("Stopped.")
      : row.state === "error"
        ? t("Something went wrong.")
        : "";
  if (problem)
    drafts.push({
      text: problem,
      tone: row.state === "error" ? "danger" : "muted",
      strong: false,
      indent,
    });
  for (const of of answerFiles({
    answer: answer?.text ?? "",
    written,
    cwd: context.cwd,
    exists: context.plain?.exists,
  }))
    for (let part = 0; part < FILE_CARD_ROWS; part += 1)
      drafts.push(blank({ indent, file: { of, row: part } }));
  if (answer)
    drafts.push(
      ...(drafts.length > 0 ? [blank()] : []),
      blank({ indent, answer: { messageId: answer.sourceId } }),
    );
  const lines = drafts.map((line, index) => ({ ...line, id: row.id, line: index }));
  answered.set(row, { key, lines });
  return lines;
}

/** A message on the right, no wider than it needs to be. */
function bubble(row: TimelineMessageRow, options: Options, wants: Partial<Draft>): Draft[] {
  const { width } = options;
  const words = wrapTerminalWords(row.text, Math.max(1, Math.floor(width * 0.72) - 4));
  const sent = (row.images ?? []).flatMap((image) => pictureDrafts(image, 0, options));
  const inner = Math.max(
    1,
    ...words.map((text) => stringWidth(text)),
    ...sent.map((line) => line.image?.columns ?? 0),
  );
  const columns = Math.min(width, inner + 4);
  const left = Math.max(0, width - columns);
  const frame = { highlight: true, surface: "element" as const };
  const at = { left, width: columns };
  return [
    blank({ ...frame, bubble: { ...at, edge: "top" } }),
    ...words.map((text) => blank({ ...frame, ...wants, text, indent: left + 2, bubble: at })),
    ...sent.map((line) => ({ ...line, ...frame, indent: left + 2, bubble: at })),
    blank({ ...frame, bubble: { ...at, edge: "bottom" } }),
  ];
}

function turnFooter(row: TimelineTurnRow, modelName: string, options: Options): Draft[] {
  const dot = options.unicode ? " · " : " - ";
  const indent = baseIndent(options.width);
  const stopped = row.state === "interrupted" || row.state === "error";
  const spans: MarkdownSpan[] = [
    ...(options.unicode
      ? [stopped ? { text: "✗ " } : { text: "✓ ", tone: "success" as const }]
      : []),
    { text: inlineTerminalText(modelName) },
    { text: dot + formatTurnDuration(row.durationMs) },
    ...(row.state === "interrupted" ? [{ text: `${dot}${t("interrupted")}` }] : []),
    ...(row.state === "error" ? [{ text: `${dot}${t("failed")}`, tone: "danger" as const }] : []),
  ];
  const text = spans.map((span) => span.text).join("");
  return text.length <= textWidth(options.width, indent)
    ? [{ text, spans, tone: "muted", strong: false, indent }]
    : wrapTerminalWords(text, textWidth(options.width, indent)).map((part) => ({
        text: part,
        tone: "muted",
        strong: false,
        indent,
      }));
}

function changesLines(row: TimelineChangesRow, options: Options): Draft[] {
  const mark = { text: options.unicode ? "±" : "+", tone: "muted" as const };
  const toolGroupId = `row:${row.id}`;
  if (row.status !== "ready")
    return inline(t`${row.text}: file counts unavailable`, mark, "muted", options);
  if (row.files.length === 0) return [];
  const additions = row.files.reduce((sum, file) => sum + file.additions, 0);
  const deletions = row.files.reduce((sum, file) => sum + file.deletions, 0);
  const counts = (added: number, removed: number): MarkdownSpan[] => [
    { text: `+${added}`, tone: "diffAdded" },
    { text: " " },
    { text: `-${removed}`, tone: "diffRemoved" },
  ];
  const spanLine = (spans: readonly MarkdownSpan[], extra: Partial<Draft> = {}): Draft => ({
    text: spans.map((span) => span.text).join(""),
    spans,
    tone: "muted",
    strong: false,
    toolGroupId,
    ...extra,
  });
  const indent = baseIndent(options.width) + 2;
  const available = textWidth(options.width, indent);
  const label = t`${row.files.length} ${row.files.length === 1 ? t("file") : t("files")} changed  `;
  return [
    spanLine([{ text: label }, ...counts(additions, deletions)], { indent, mark }),
    ...(options.expanded
      ? row.files.flatMap((file) => {
          const path = relativePath(file.path, options.context.cwd);
          const total = `  +${file.additions} -${file.deletions}`;
          return path.length + total.length <= available
            ? [
                spanLine(
                  [{ text: path }, { text: "  " }, ...counts(file.additions, file.deletions)],
                  { indent },
                ),
              ]
            : wrapTerminalLines(path + total, available).map((text) =>
                spanLine([{ text }], { indent }),
              );
        })
      : []),
  ];
}

function activityLines(
  row: TimelineActivityRow,
  options: Options,
  fetched: string | undefined,
): readonly Draft[] {
  const { width, expanded, unicode } = options;
  const indent = baseIndent(width);
  const toolGroupId = `row:${row.id}`;
  if (row.activityKind === "proposed_plan") {
    // A plan is what the turn produced, so it reads like a reply and never hides behind details.
    return card(
      [
        { text: t("Proposed plan (Ctrl+L to act on it)"), tone: "highlight", strong: true, indent },
        blank(),
        ...markdownDrafts(row.detail ?? row.text, indent, options),
      ],
      "highlight",
    );
  }
  const failed = isFailure(row);
  if (row.tool) return toolLines(row, row.tool, options, fetched, failed);
  if (failed) {
    const text = [row.text, row.detail].filter(Boolean).join("\n");
    return card(
      wrapTerminalWords(text, textWidth(width, indent)).map((part) => ({
        text: part,
        tone: "danger",
        strong: false,
        indent,
      })),
      "danger",
    );
  }
  if (row.kind === "reasoning") {
    const body = fetched ?? row.detail ?? row.text;
    const title = thoughtTitle(row.text || body);
    if (!expanded)
      return inline(
        title ? t`Thought: ${title}` : t("Thought"),
        { text: "+", tone: "muted" },
        "muted",
        options,
      )
        .slice(0, 1)
        .map((line) => ({ ...line, toolGroupId }));
    const thought = markdownDrafts(
      [row.text, fetched ?? row.detail].filter(Boolean).join("\n\n"),
      indent + 2,
      options,
    );
    return thought.map((line, index) => ({
      ...line,
      tone: "muted",
      toolGroupId,
      ...(index === 0 ? { mark: { text: "-", tone: "muted" as const } } : {}),
    }));
  }
  if (!expanded) return [];
  // Subagents report their progress in Markdown.
  const progress = markdownDrafts(
    [row.toolName, row.text].filter(Boolean).join(" - "),
    indent + 2,
    options,
  );
  return [
    ...progress.map((line, index) => ({
      ...line,
      tone: "muted" as const,
      ...(index === 0 ? { mark: { text: unicode ? "·" : "-", tone: "muted" as const } } : {}),
    })),
    ...detailBlock(row.detail, "muted", options, DETAIL_LIMIT, toolGroupId),
  ];
}

/** The first line of a thought, without the Markdown models like to wrap titles in. */
const thoughtTitle = (text: string) => {
  const title = inlineTerminalText(text.trim().split("\n")[0] ?? "")
    .replace(/^[#*_\s]+|[*_\s]+$/gu, "")
    .trim();
  // What the server calls a thought the provider keeps to itself.
  return title === "Thinking" ? "" : title;
};

function relativePath(path: string, cwd: string | null | undefined) {
  if (!cwd) return path;
  const root = cwd.endsWith("/") ? cwd : `${cwd}/`;
  return path.startsWith(root) ? path.slice(root.length) : path;
}
const shortenPaths = (text: string, cwd: string | null | undefined) =>
  cwd && cwd !== "/" ? text.replaceAll(cwd.endsWith("/") ? cwd : `${cwd}/`, "") : text;

function toolLines(
  row: TimelineActivityRow,
  tool: NonNullable<TimelineActivityRow["tool"]>,
  options: Options,
  fetched: string | undefined,
  failed: boolean,
): readonly Draft[] {
  const { width, expanded, unicode, context } = options;
  const { group } = tool;
  const running = row.status === "inProgress";
  const tone: ThemeToken = failed ? "danger" : running ? "text" : "muted";
  const symbol = failed ? (unicode ? "✗" : "x") : TOOL_MARKS[group][unicode ? 0 : 1];
  const mark: ConversationMark = {
    text: symbol,
    tone,
    ...(running ? { spin: true } : {}),
  };
  const toolGroupId = `row:${row.id}`;
  const detail = fetched === undefined ? row.detail : normalizeTerminalText(fetched);
  const title =
    group === "command" ? tool.title : shortenPaths(inlineTerminalText(tool.title), context.cwd);
  const suffix =
    row.status === "declined" ? t(" (declined)") : row.status === "stopped" ? t(" (stopped)") : "";

  if (group === "todo" && row.detail) {
    const indent = baseIndent(width);
    return card(
      [
        { text: t("Todos"), tone: "muted", strong: false, indent },
        blank(),
        ...row.detail.split("\n").flatMap((step) => {
          const done = /^\[[xX]\]/u.test(step);
          const label = step.replace(/^\[[ xX]\]\s*/u, "");
          return wrapTerminalWords(label, textWidth(width, indent + 4)).map(
            (text, index): Draft => ({
              text,
              tone: done ? "muted" : "text",
              strong: false,
              indent: indent + 4,
              ...(index === 0
                ? {
                    mark: {
                      text: done ? (unicode ? "[✓]" : "[x]") : "[ ]",
                      tone: "muted" as const,
                    },
                  }
                : {}),
            }),
          );
        }),
      ],
      "background",
    );
  }

  const showBody = expanded || failed || showsOutput(group);
  const body = showBody && detail?.trim() ? detail.replace(/\s+$/u, "") : "";
  const framed = body !== "" && (group === "command" || group === "edit");
  const heading = inline(
    title + suffix,
    mark,
    framed && !failed ? "text" : tone,
    options,
    group === "command" && !failed,
  );
  const clickable = limitLines(
    heading.map((line) => ({ ...line, toolGroupId })),
    expanded ? DETAIL_LIMIT : body ? OUTPUT_PREVIEW : 3,
    heading.length,
    baseIndent(width) + 2,
    options,
    toolGroupId,
  );
  if (!body) return clickable;

  if (framed) {
    const diff = group === "edit" && !failed ? diffDrafts(body, row, options, toolGroupId) : null;
    const lines =
      diff ?? detailBlock(body, failed ? "danger" : "text", options, OUTPUT_PREVIEW, toolGroupId);
    const frame = { bar: "background", surface: "panel" } as const;
    return [
      blank(frame),
      ...clickable.map((line) => ({ ...line, ...frame })),
      blank(frame),
      ...lines.map((line) => ({
        ...line,
        bar: "background" as const,
        surface: line.surface ?? ("panel" as const),
      })),
      blank(frame),
    ];
  }
  return [
    ...clickable,
    ...detailBlock(body, failed ? "danger" : "muted", options, OUTPUT_PREVIEW, toolGroupId),
  ];
}

/** Printed text, cut to a few lines until the reader opens it. */
function detailBlock(
  detail: string | undefined,
  tone: ThemeToken,
  options: Options,
  preview: number,
  toolGroupId: string,
): Draft[] {
  if (!detail) return [];
  const indent = baseIndent(options.width) + 2;
  const limit = options.expanded ? DETAIL_LIMIT : preview;
  const source = detail.split("\n");
  // One extra source line is enough to know there is more, whatever the output's size.
  const wrapped = source
    .slice(0, limit + 1)
    .flatMap((text) => wrapTerminalLines(text, textWidth(options.width, indent)));
  return limitLines(
    wrapped.map((text) => ({ text, tone, strong: false, indent })),
    limit,
    source.length,
    indent,
    options,
    toolGroupId,
  );
}

function limitLines(
  lines: readonly Draft[],
  limit: number,
  total: number,
  indent: number,
  options: Options,
  toolGroupId: string,
): Draft[] {
  if (lines.length <= limit) return [...lines];
  const more = Math.max(lines.length, total) - limit;
  return [
    ...lines.slice(0, limit),
    {
      text: t`${options.unicode ? "…" : "..."} +${more} lines${options.expanded ? "" : t(" (click or Ctrl+O to expand)")}`,
      tone: "muted",
      strong: false,
      indent,
      toolGroupId,
    },
  ];
}

/** A file's edit with line numbers, or null when the text is not a diff. */
function diffDrafts(
  diff: string,
  row: TimelineActivityRow,
  options: Options,
  toolGroupId: string,
): Draft[] | null {
  const lines = diff.split("\n");
  const numbered = lines.some((line) => line.startsWith("@@"));
  if (!numbered && !lines.some((line) => /^[+-]/u.test(line))) return null;
  // Without hunk headers every line still says whether it was added or removed.
  const parsed = parseDiffRows(numbered ? diff : `@@ -1 +1 @@\n${diff}`).filter(
    (line) => line.kind !== "meta",
  );
  const limit = options.expanded ? DETAIL_LIMIT : DIFF_PREVIEW;
  const digits = Math.max(
    2,
    ...parsed.slice(0, limit + 1).map((line) => String(line.newLine ?? line.oldLine ?? "").length),
  );
  const gutter = numbered ? digits + 1 : 0;
  const base = baseIndent(options.width) + 2;
  const indent = base + gutter + 2;
  const available = textWidth(options.width, indent);
  const path = row.files?.[0] ?? "";
  const drafts: Draft[] = [];
  parsed.forEach((line, index) => {
    if (drafts.length > limit) return;
    if (line.kind === "hunk") {
      if (index > 0)
        drafts.push({ text: options.unicode ? "⋮" : ":", tone: "muted", strong: false, indent });
      return;
    }
    const sign = line.kind === "add" ? "+" : line.kind === "del" ? "-" : " ";
    const color: ThemeToken =
      line.kind === "add" ? "diffAdded" : line.kind === "del" ? "diffRemoved" : "muted";
    const surface: ThemeToken =
      line.kind === "add"
        ? "diffAddedBackground"
        : line.kind === "del"
          ? "diffRemovedBackground"
          : "panel";
    const number = numbered ? String(line.newLine ?? line.oldLine ?? "").padStart(digits) : "";
    wrapTerminalLines(line.code.replaceAll("\t", "  "), available).forEach((text, part) => {
      drafts.push({
        text,
        tone: "text",
        strong: false,
        indent,
        surface,
        spans: diffSyntaxTokens(text, path).map((token) => ({
          text: token.text,
          tone: SYNTAX_TONES[token.kind],
        })),
        ...(part === 0
          ? { mark: { text: `${number}${numbered ? " " : ""}${sign}`, tone: color } }
          : {}),
      });
    });
  });
  if (drafts.length === 0) return null;
  return limitLines(drafts, limit, parsed.length, base, options, toolGroupId);
}
