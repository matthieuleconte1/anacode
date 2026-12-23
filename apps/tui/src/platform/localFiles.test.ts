import { describe, expect, it } from "@effect/vitest";
import { answerFiles } from "../features/chat/answerFiles.ts";
import { fileCommand } from "./localFiles.ts";

describe("files an answer made", () => {
  it("opens documents, and only shows anything that could run", () => {
    expect(fileCommand("/home/a/Report.pdf", "darwin", {})?.args).toEqual(["/home/a/Report.pdf"]);
    expect(fileCommand("/home/a/setup.command", "darwin", {})?.args).toEqual([
      "-R",
      "/home/a/setup.command",
    ]);
    expect(fileCommand("/home/a/setup.sh", "linux", { DISPLAY: ":0" })?.args).toEqual(["/home/a"]);
    expect(fileCommand("/home/a/Report.pdf", "darwin", { SSH_TTY: "/dev/pts/1" })).toBeNull();
  });

  it("gives a card to the files the answer names, not to the script that made them", () => {
    const files = (answer: string) =>
      answerFiles({
        answer,
        written: ["/chat/make_pdf.py"],
        cwd: "/chat",
        exists: (path) => ["/chat/make_pdf.py", "/chat/My_notes.pdf"].includes(path),
      }).map((file) => file.path);
    expect(files("Here is `My_notes.pdf`, and not `missing.pdf`.")).toEqual(["/chat/My_notes.pdf"]);
    expect(files("Done.")).toEqual(["/chat/make_pdf.py"]);
  });
});
