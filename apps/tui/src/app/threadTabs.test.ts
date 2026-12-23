import { describe, expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import { closeTab, cycleTab, layoutTabs, openTab, parseTabs, reopenTab } from "./threadTabs.ts";

const [a, b, c] = ["a", "b", "c"].map((id) => ThreadId.make(id)) as [ThreadId, ThreadId, ThreadId];

describe("thread tabs", () => {
  it("closes toward the next tab and reopens in the same place", () => {
    const tabs = parseTabs(JSON.stringify([a, b, c]));
    const middle = closeTab(tabs, b);
    expect(middle).toMatchObject({ next: c, tabs: { open: [a, c] } });
    expect(closeTab(tabs, c).next).toBe(b);
    expect(reopenTab(middle.tabs, () => true)).toMatchObject({ id: b, tabs: { open: [a, b, c] } });
    expect(reopenTab(middle.tabs, () => false)).toMatchObject({ id: undefined });
    expect(openTab(tabs, b)).toBe(tabs);
    expect(cycleTab(tabs.open, c, 1)).toBe(a);
    expect(cycleTab(tabs.open, null, -1)).toBe(c);
    expect(parseTabs("not json").open).toEqual([]);
  });

  it("always fits the row and keeps the active tab on screen", () => {
    for (let available = 24; available <= 200; available += 7)
      for (let count = 1; count <= 40; count += 3)
        for (let active = -1; active < count; active += 1) {
          const { start, widths, before, after } = layoutTabs(count, active, available, 5);
          const markers = [before, after].reduce(
            (sum, hidden) => sum + (hidden > 0 ? String(hidden).length + 2 : 0),
            0,
          );
          expect(widths.reduce((sum, width) => sum + width, markers)).toBeLessThanOrEqual(
            available,
          );
          expect(before + widths.length + after).toBe(count);
          if (active !== -1) {
            expect(active).toBeGreaterThanOrEqual(start);
            expect(active).toBeLessThan(start + widths.length);
          }
        }
  });
});
