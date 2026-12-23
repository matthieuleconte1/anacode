import { describe, expect, it } from "@effect/vitest";
import { conversationLines } from "./conversationLines.ts";
import type { TimelineRow } from "../features/chat/timeline.ts";
import type { ToolGroup } from "../features/chat/toolPresentation.ts";
import { EventId, MessageId, TurnId } from "@t3tools/contracts";

const base = {
  turnId: TurnId.make("turn-1"),
  createdAt: "2026-01-01T00:00:00.000Z",
  sourceId: EventId.make("event-1"),
};

describe("conversationLines", () => {
  it("toggles assistant and reasoning Markdown while leaving commands and their output literal", () => {
    const rows: TimelineRow[] = [
      {
        ...base,
        sourceId: MessageId.make("reply"),
        id: "reply",
        source: "message",
        kind: "assistant",
        text: "**Answer**",
        streaming: true,
      },
      {
        ...base,
        id: "thought",
        source: "activity",
        kind: "reasoning",
        text: "**Thinking**",
        detail: "- Next step",
        activityKind: "reasoning",
        activityTone: "info",
      },
      {
        ...base,
        id: "cmd",
        source: "activity",
        kind: "tool",
        text: "Command",
        command: "echo '**literal**'",
        tool: { group: "command", title: "echo '**literal**'" },
        detail: "**literal**",
        activityKind: "tool.completed",
        activityTone: "tool",
      },
    ];
    const rendered = conversationLines(rows, 80, true)
      .map((line) => line.text)
      .join("\n");
    expect(rendered).toContain("Answer");
    expect(rendered).not.toContain("**Answer**");
    expect(rendered).not.toContain("**Thinking**");
    expect(rendered).toContain("• Next step");
    expect(rendered).toContain("echo '**literal**'");
    expect(rendered.split("\n")).toContain("**literal**");
    const raw = conversationLines(rows, 80, true, new Map(), false)
      .map((line) => line.text)
      .join("\n");
    expect(raw).toContain("**Answer**");
    expect(raw).toContain("**Thinking**");
    expect(raw).toContain("- Next step");
  });
  const tool = (
    id: string,
    status = "completed" as "completed" | "inProgress" | "failed",
    group: ToolGroup = "read",
  ): TimelineRow => ({
    ...base,
    id,
    source: "activity",
    kind: "tool",
    text: id,
    activityKind: "tool.completed",
    activityTone: "tool",
    status,
    tool: { group, title: `Read ${id}` },
    detail: `output ${id}`,
  });

  it("shows a proposed plan inline between tools, without expanding details", () => {
    const tool = (id: string): TimelineRow => ({
      ...base,
      id,
      source: "activity",
      kind: "tool",
      text: id,
      activityKind: "tool.completed",
      activityTone: "tool",
      status: "completed",
      tool: { group: "read", title: `Read ${id}` },
    });
    const rows: TimelineRow[] = [
      tool("first"),
      {
        ...base,
        id: "plan",
        source: "activity",
        kind: "activity",
        text: "# Add search",
        detail: "# Add search\n\n- Index the projects",
        activityKind: "proposed_plan",
        activityTone: "info",
      },
      tool("second"),
    ];
    const text = conversationLines(rows, 60, false).map((line) => line.text);
    expect(text).toContain("Proposed plan (Ctrl+L to act on it)");
    expect(text.some((line) => line.includes("Index the projects"))).toBe(true);
    // A plan splits the tool group, so what ran before and after stays in order around it.
    const at = (needle: string) => text.findIndex((line) => line.includes(needle));
    expect(at("first")).toBeLessThan(at("Proposed plan"));
    expect(at("Proposed plan")).toBeLessThan(at("second"));
  });

  it("folds a run of calls into one line in the compact view, and shows what is running", () => {
    const rows = [
      tool("a", "completed", "command"),
      tool("b", "failed", "command"),
      tool("c", "completed", "edit"),
      tool("d", "inProgress", "command"),
    ];
    const text = (open?: ReadonlyMap<string, boolean>, expanded = false) =>
      conversationLines(rows, 100, expanded, open, true, true, { compact: true })
        .map((line) => line.text)
        .filter(Boolean);
    expect(text()).toEqual(["Ran 2 commands, changed 1 file (1 failed)", "Read d"]);
    expect(text(new Map([["tools:a", true]]))).toContain("output a");
    expect(text(undefined, true)).toContain("output a");
  });

  it("collapses finished lookups and supports individual and global expansion", () => {
    const rows = [tool("a"), tool("b"), tool("c")];
    const collapsed = conversationLines(rows, 100, false);
    expect(collapsed.filter((line) => line.text)).toHaveLength(1);
    expect(collapsed[0]).toMatchObject({ toolGroupId: "tools:a", text: "Explored: 3 reads" });
    const text = (...options: [boolean, ReadonlyMap<string, boolean>?]) =>
      conversationLines(rows, 100, ...options).map((line) => line.text);
    expect(text(true)).toContain("output c");
    const opened = text(false, new Map([["tools:a", true]]));
    expect(opened).toContain("Read c");
    expect(opened).not.toContain("output c");
    expect(
      text(
        false,
        new Map([
          ["tools:a", true],
          ["row:c", true],
        ]),
      ),
    ).toContain("output c");
    expect(
      conversationLines(rows, 100, true, new Map([["tools:a", false]])).filter((line) => line.text),
    ).toHaveLength(1);
  });

  it("keeps running and failed tools visible and never groups across turns or messages", () => {
    const rows: TimelineRow[] = [
      tool("a"),
      tool("b"),
      tool("live", "inProgress"),
      tool("failed", "failed"),
      tool("c"),
      { ...tool("d"), turnId: TurnId.make("turn-2") },
      {
        ...base,
        id: "reply",
        sourceId: MessageId.make("reply"),
        source: "message",
        kind: "assistant",
        text: "Reply",
        streaming: false,
      },
      tool("e"),
    ];
    const lines = conversationLines(rows, 100, false);
    expect(lines.filter((line) => line.toolGroupId?.startsWith("tools:"))).toHaveLength(1);
    expect(lines.find((line) => line.text === "Read live")?.mark?.spin).toBe(true);
    expect(lines.find((line) => line.text === "Read failed")?.mark?.text).toBe("✗");
    const text = lines.map((line) => line.text);
    expect(text).toEqual(expect.arrayContaining(["output failed", "Read c", "Read d", "Reply"]));
  });

  it("shows commands with what they printed and only the title of a thought until expanded", () => {
    const rows: TimelineRow[] = [
      {
        ...base,
        id: "a",
        source: "activity",
        kind: "tool",
        text: "Ran command",
        activityKind: "tool.completed",
        activityTone: "tool",
        status: "completed",
        command: "npm test",
        detail: "12 passed",
        tool: { group: "command", title: "npm test" },
      },
      {
        ...base,
        id: "b",
        source: "activity",
        kind: "reasoning",
        text: "**Weighing options**",
        detail: "The long part",
        activityKind: "reasoning",
        activityTone: "info",
      },
    ];
    const collapsed = conversationLines(rows, 80, false)
      .map((line) => line.text)
      .join("\n");
    expect(collapsed).toContain("npm test");
    expect(collapsed).not.toContain("Ran command");
    expect(collapsed).toContain("12 passed");
    expect(collapsed).toContain("Thought: Weighing options");
    expect(collapsed).not.toContain("The long part");
    expect(
      conversationLines(rows, 80, true)
        .map((line) => line.text)
        .join("\n"),
    ).toContain("The long part");
  });

  it("totals a checkpoint's file changes, and lists the files when opened", () => {
    const rows: TimelineRow[] = [
      {
        ...base,
        id: "c",
        source: "checkpoint",
        kind: "changes",
        text: "Turn 1 file changes",
        status: "ready",
        files: [
          { path: "src/a.ts", kind: "modified", additions: 12, deletions: 3 },
          { path: "src/b.ts", kind: "added", additions: 5, deletions: 0 },
        ],
      },
    ];
    const text = (expanded: boolean) =>
      conversationLines(rows, 80, expanded).map((line) => line.text);
    expect(text(false)).toEqual(["2 files changed  +17 -3", ""]);
    expect(text(true)).toEqual([
      "2 files changed  +17 -3",
      "src/a.ts  +12 -3",
      "src/b.ts  +5 -0",
      "",
    ]);
  });

  it("sets user messages apart without role headings or raising the space around them", () => {
    const rows: TimelineRow[] = [
      {
        ...base,
        id: "user",
        source: "message",
        sourceId: MessageId.make("user-message"),
        kind: "user",
        text: "hello",
        streaming: false,
      },
      {
        ...base,
        id: "assistant",
        source: "message",
        sourceId: MessageId.make("assistant-message"),
        kind: "assistant",
        text: "hi there",
        streaming: false,
      },
    ];

    const lines = conversationLines(rows, 40, false);

    expect(lines.map((line) => line.text)).toEqual(["", "hello", "", "", "hi there", ""]);
    expect(lines.slice(0, 3).every((line) => line.highlight && line.bar === "secondary")).toBe(
      true,
    );
    expect(lines.slice(3).every((line) => line.highlight === undefined && !line.bar)).toBe(true);
  });

  it("reserves horizontal padding when wrapping highlighted user messages", () => {
    const lines = conversationLines(
      [
        {
          ...base,
          id: "user",
          source: "message",
          sourceId: MessageId.make("user-message"),
          kind: "user",
          text: "123456789",
          streaming: false,
        },
      ],
      10,
      false,
    );

    expect(lines.map((line) => line.text)).toEqual(["", "123456789", "", ""]);
    expect(lines.every((line) => (line.indent ?? 0) + line.text.length <= 10)).toBe(true);
  });

  it("word-wraps multiline user messages inside the highlighted padding", () => {
    const lines = conversationLines(
      [
        {
          ...base,
          id: "user",
          source: "message",
          sourceId: MessageId.make("user"),
          kind: "user",
          text: "hello beautiful world\nsecond line",
          streaming: false,
        },
      ],
      12,
      false,
    );
    expect(lines.map((line) => line.text)).toEqual([
      "",
      "hello",
      "beautiful",
      "world",
      "second line",
      "",
      "",
    ]);
    expect(lines.slice(0, -1).every((line) => line.highlight)).toBe(true);
  });
});

describe("pictures", () => {
  const key = "file:/work/shot.png";
  const reply: TimelineRow = {
    id: "reply",
    source: "message",
    sourceId: MessageId.make("reply"),
    kind: "assistant",
    turnId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    text: "Before\n\n![Shot](shot.png)\n\nAfter",
    streaming: false,
  };
  const draw = (images?: ReadonlyMap<string, { width: number; height: number } | null>) =>
    conversationLines([reply], 60, false, new Map(), true, true, { cwd: "/work", images });

  it("keeps the name until the picture is loaded, then makes room for it", () => {
    const waiting = draw(new Map()).filter((line) => line.wants);
    expect(waiting.map((line) => line.wants?.[0]?.key)).toEqual([key]);
    expect(waiting[0]?.text).toContain("Shot");

    const loaded = draw(new Map([[key, { width: 320, height: 160 }]]));
    const rows = loaded.filter((line) => line.image);
    expect(rows.map((line) => line.image?.row)).toEqual([...rows.keys()]);
    expect(rows).toHaveLength(10);
    expect(loaded.some((line) => line.text.includes("Shot"))).toBe(false);
    expect(loaded.some((line) => line.text.includes("After"))).toBe(true);
  });

  it("stays plain text where pictures cannot be drawn", () => {
    expect(draw().some((line) => line.wants ?? line.image)).toBe(false);
  });
});
