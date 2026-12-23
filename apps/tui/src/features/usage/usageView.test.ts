import { describe, expect, it } from "@effect/vitest";
import type { UsageProviderKind } from "@t3tools/contracts";
import {
  chartCeiling,
  chartCells,
  chartLabels,
  fitColumns,
  type ChartColumn,
} from "./usageView.ts";

const column = (
  label: string,
  values: Partial<Record<UsageProviderKind, number>>,
): ChartColumn => ({
  label,
  total: Object.values(values).reduce((sum, value) => sum + value, 0),
  byProvider: new Map(Object.entries(values) as [UsageProviderKind, number][]),
});

describe("usage chart", () => {
  it("stacks providers from the bottom and shows the smallest use", () => {
    const cells = chartCells(
      [column("a", { claude: 5, codex: 5 }), column("b", { codex: 0.01 }), column("c", {})],
      ["claude", "codex"],
      10,
      2,
    );
    expect(cells).toEqual([
      [
        ["codex", "codex"],
        [null, null],
        [null, null],
      ],
      [
        ["claude", "claude"],
        [null, "codex"],
        [null, null],
      ],
    ]);
  });

  it("adds days together rather than dropping them when they do not fit", () => {
    const days = Array.from({ length: 90 }, (_, index) => column(`d${index}`, { claude: 1 }));
    const fitted = fitColumns(days, 40);
    expect(fitted).toHaveLength(30);
    expect(fitted.reduce((sum, item) => sum + item.total, 0)).toBe(90);
    expect(fitted[0]?.label).toBe("d0 to d2");
  });

  it("keeps the scale round and the labels apart", () => {
    expect([0, 0.03, 7, 21, 1200].map(chartCeiling)).toEqual([1, 0.05, 10, 25, 2000]);
    expect(
      chartLabels([column("Dec 1", {}), column("Dec 2", {}), column("Dec 9", {})], 4, 13),
    ).toBe("Dec 1   Dec 9");
  });
});
