import { describe, expect, it } from "@effect/vitest";
import { completeShellWord, matchShellEntries, shellWordAt } from "./shellCompletion.ts";

const at = (text: string) => shellWordAt(text, text.length);
const complete = (text: string, name: string, folder = false) =>
  completeShellWord(text, at(text)!, { name, folder }).text;

describe("shell completion", () => {
  it.each([
    ["gi", "command", "", "gi"],
    ["git status && l", "command", "", "l"],
    ["A=1 sudo l", "command", "", "l"],
    ["cd ", "folder", "", ""],
    ["cd ../s", "folder", "../", "s"],
    ["./b", "path", "./", "b"],
    ["cat 'My files/a b", "path", "My files/", "a b"],
    ["cat My\\ files/a > ou", "path", "", "ou"],
    ["tool --out=build/a", "path", "build/", "a"],
  ])("reads %s", (text, kind, folder, name) => {
    expect(at(text)).toMatchObject({ kind, folder, name });
  });

  it("leaves options, variables, and the middle of a word alone", () => {
    for (const text of ["ls -l", "cat $HOME/a", 'cat "$A', "cat a\\"]) expect(at(text)).toBe(null);
    expect(shellWordAt("cat notes", 5)).toBe(null);
  });

  it("writes names the shell reads back as they are", () => {
    expect(complete("cat a", "a b$(x).txt")).toBe("cat a\\ b\\$\\(x\\).txt ");
    expect(complete('cat "a', 'a "b".txt')).toBe('cat "a \\"b\\".txt" ');
    expect(complete("cat 'a", "a'b")).toBe("cat 'a'\\''b' ");
    expect(complete("cat 'My files/a", "a b", true)).toBe("cat 'My files/a b/");
    expect(complete("cat ~/My\\ files/A", "a")).toBe("cat ~/My\\ files/a ");
    expect(complete("rm ", "-rf")).toBe("rm ./-rf ");
  });

  it("offers folders first, hidden names only when asked, and only folders to cd", () => {
    const entries = [
      { name: "source.ts", folder: false },
      { name: "src", folder: true },
      { name: ".secret", folder: true },
      { name: "resources", folder: true },
    ];
    const names = (text: string) => matchShellEntries(at(text)!, entries).map(({ name }) => name);
    expect(names("cat s")).toEqual(["src", "source.ts"]);
    expect(names("cat so")).toEqual(["source.ts", "resources"]);
    expect(names("cd ")).toEqual(["resources", "src"]);
    expect(names("cat .")).toEqual([".secret"]);
    expect(names("cat source.ts")).toEqual([]);
    const commands = ["gid", "git-shell", "git"].map((name) => ({ name, folder: false }));
    expect(matchShellEntries(at("gi")!, commands).map(({ name }) => name)).toEqual([
      "git",
      "gid",
      "git-shell",
    ]);
  });
});
