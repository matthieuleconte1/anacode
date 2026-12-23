import { describe, expect, it } from "@effect/vitest";
import { imageCells, markdownImage } from "./transcriptImages.ts";

describe("transcript images", () => {
  it("shows files and never loads a web address", () => {
    expect(markdownImage("shots/home.png", "Home", "/work/app")).toMatchObject({
      name: "Home",
      source: { type: "file" },
    });
    expect(markdownImage("https://example.com/a.png?secret=1", "", "/work/app")).toBeNull();
    expect(markdownImage("shots/logo.svg", "", "/work/app")).toBeNull();
  });

  it("keeps the shape, never enlarges, and stays under a screenful", () => {
    expect(imageCells({ width: 1600, height: 800 }, 40, 2)).toEqual({ columns: 40, rows: 10 });
    expect(imageCells({ width: 80, height: 80 }, 100, 2)).toEqual({ columns: 10, rows: 5 });
    const tall = imageCells({ width: 1000, height: 4000 }, 100, 2);
    expect(tall.rows).toBeLessThanOrEqual(18);
    expect(tall.columns).toBe(9);
  });
});
