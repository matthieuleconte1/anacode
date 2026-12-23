import { describe, expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import { darkTheme } from "../ui/theme.ts";
import { formatFarewell } from "./farewell.ts";

const open = {
  threadId: ThreadId.make("abc-1"),
  title: "Fix\nthe\x1b[31m login",
  theme: darkTheme,
  face: "anacode" as const,
};

describe("farewell", () => {
  it("shows the logo, the conversation, and how to come back", () => {
    const text = formatFarewell(open, { color: false, unicode: true }, 80);
    expect(text).toBe(
      [
        "",
        `${" ".repeat(30)}▄     `,
        "  ▀▀▀█ █▀▀▄ ▀▀▀█ █▀▀▀ █▀▀█ █▀▀█ █▀▀█",
        "  █▀▀█ █  █ █▀▀█ █    █  █ █  █ █▀▀▀",
        "  ▀▀▀▀ ▀▀▀▀ ▀▀▀▀ ▀▀▀▀ ▀▀▀▀ ▀▀▀▀ ▀▀▀▀",
        "",
        text.split("\n")[6],
        "  Continue  anacode -r abc-1",
        "",
        "",
      ].join("\n"),
    );
    expect(text).toMatch(/Session +Fix the/u);
    // A title comes from an agent, so it must not reach the terminal as commands.
    expect(text).not.toContain("\x1b");
  });
  it("names the command that opens Attenna again", () => {
    const text = formatFarewell({ ...open, face: "attenna" }, { color: false, unicode: false }, 80);
    expect(text).toContain("  Attenna\n");
    expect(text).toContain("atn -r abc-1");
  });
});
