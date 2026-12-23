import { describe, expect, it } from "vite-plus/test";
import { projectColor } from "./projectColor.ts";
import { darkTheme, lightTheme } from "./theme.ts";

describe("projectColor", () => {
  it.each([
    ["Anacode", "#a78bfa"],
    ["dotfiles", "#4ade80"],
    ["  Café ", "#e879f9"],
    ["日本", "#22d3ee"],
    ["", "#e879f9"],
  ])("gives %j the color the web app gives it", (title, color) => {
    expect(projectColor({ title }, darkTheme)).toBe(color);
  });

  it("uses the icon's own color, with a darker shade on a light page", () => {
    const project = {
      title: "Anacode",
      projectIcon: { kind: "lucide", name: "rocket", color: "teal" },
    } as const;
    expect(projectColor(project, darkTheme)).toBe("#2dd4bf");
    expect(projectColor(project, lightTheme)).toBe("#0d9488");
  });
});
