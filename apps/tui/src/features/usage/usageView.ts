import {
  PROVIDER_DISPLAY_NAMES,
  ProviderDriverKind,
  type UsageProviderKind,
  type UsageSummaryInput,
} from "@t3tools/contracts";
import {
  enumerateDays,
  enumerateHourStarts,
  formatDayShort,
  formatHourShort,
  makeWindow,
} from "@t3tools/shared/usageFormat";
import type { MergedUsage } from "@t3tools/shared/usageMerge";
import { t } from "../../ui/language.ts";

export const USAGE_VIEWS = [
  { id: "limits", label: "Limits" },
  { id: "tokens", label: "Tokens" },
  { id: "cost", label: "Cost" },
] as const;
export type UsageView = (typeof USAGE_VIEWS)[number]["id"];
/** What a chart adds up. Limits are percentages, so they have none. */
export type UsageMetric = Exclude<UsageView, "limits">;

export const USAGE_PERIODS = [
  { days: 1, label: "24h" },
  { days: 7, label: "7d" },
  { days: 30, label: "30d" },
  { days: 90, label: "90d" },
] as const;

export const usageWindow = (days: number) =>
  makeWindow(days, undefined, days === 1 ? "hour" : "day");

const PROVIDERS: Readonly<
  Record<UsageProviderKind, { readonly driver: string; readonly label?: string }>
> = {
  codex: { driver: "codex" },
  claude: { driver: "claudeAgent", label: "Claude Code" },
  grok: { driver: "grok" },
  cursor: { driver: "cursor" },
  opencode: { driver: "opencode" },
  antigravity: { driver: "antigravity" },
  pi: { driver: "pi" },
  muse: { driver: "muse" },
};

export const driverLabel = (driver: string) =>
  PROVIDER_DISPLAY_NAMES[ProviderDriverKind.make(driver)] ?? driver;

export const usageProviderDriver = (provider: UsageProviderKind) => PROVIDERS[provider].driver;
export const usageProviderLabel = (provider: UsageProviderKind) =>
  PROVIDERS[provider].label ?? driverLabel(PROVIDERS[provider].driver);

/** The colors T3 Code's own charts use. Drivers left out are drawn in the text color. */
const DRIVER_COLORS: Readonly<Record<string, string>> = {
  claudeAgent: "#d97757",
  cursor: "#8b8b8b",
  grok: "#b4b4b4",
  opencode: "#5b9bbd",
  antigravity: "#8c7bd1",
  pi: "#4d9f8a",
  muse: "#0866ff",
};
export const driverColor = (driver: string): string | undefined => DRIVER_COLORS[driver];

export interface ChartColumn {
  readonly label: string;
  readonly total: number;
  readonly byProvider: ReadonlyMap<UsageProviderKind, number>;
}

/** One column per day, or per hour for the last 24, with the empty ones left in. */
export function usageColumns(
  usage: MergedUsage,
  window: UsageSummaryInput,
  metric: UsageMetric,
): readonly ChartColumn[] {
  const field = metric === "cost" ? "costUsd" : "totalTokens";
  const column = (
    label: string,
    entry: MergedUsage["daily"][number] | MergedUsage["hourly"][number] | undefined,
  ): ChartColumn => ({
    label,
    total: entry?.[field] ?? 0,
    byProvider: new Map(
      [...(entry?.byProvider ?? [])].map(([provider, totals]) => [provider, totals[field]]),
    ),
  });
  if (window.sinceTime && window.untilTime) {
    const hours = new Map(usage.hourly.map((hour) => [Date.parse(hour.hourStart), hour]));
    return enumerateHourStarts(window.sinceTime, window.untilTime).map((start) =>
      column(formatHourShort(start, window.timeZone), hours.get(Date.parse(start))),
    );
  }
  const days = new Map(usage.daily.map((day) => [day.day, day]));
  return enumerateDays(window.sinceDay, window.untilDay).map((day) =>
    column(formatDayShort(day), days.get(day)),
  );
}

/** Adds neighbors together until the columns fit. */
export function fitColumns(columns: readonly ChartColumn[], width: number): readonly ChartColumn[] {
  const size = Math.max(1, Math.ceil(columns.length / Math.max(1, width)));
  if (size === 1) return columns;
  return Array.from({ length: Math.ceil(columns.length / size) }, (_, index) => {
    const group = columns.slice(index * size, (index + 1) * size);
    const byProvider = new Map<UsageProviderKind, number>();
    for (const column of group)
      for (const [provider, value] of column.byProvider)
        byProvider.set(provider, (byProvider.get(provider) ?? 0) + value);
    const [first, last] = [group[0]!, group.at(-1)!];
    return {
      label: first === last ? first.label : `${first.label} to ${last.label}`,
      total: group.reduce((sum, column) => sum + column.total, 0),
      byProvider,
    };
  });
}

/** A round number at or above the value, for the top of the scale. */
export function chartCeiling(value: number) {
  if (value <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 2.5, 5, 10].find((step) => step * unit >= value) ?? 10) * unit;
}

/** Who fills the upper and the lower half of one character. */
export type ChartCell = readonly [UsageProviderKind | null, UsageProviderKind | null];

/**
 * Stacks each column from the bottom. Half blocks double the height a terminal row can show. Rows
 * come top first, each with one cell per column.
 */
export function chartCells(
  columns: readonly ChartColumn[],
  providers: readonly UsageProviderKind[],
  ceiling: number,
  height: number,
): readonly (readonly ChartCell[])[] {
  const halves = height * 2;
  const stacks = columns.map((column) => {
    const stack: UsageProviderKind[] = [];
    let sum = 0;
    for (const provider of providers) {
      sum += column.byProvider.get(provider) ?? 0;
      const top = Math.min(halves, Math.round((sum / ceiling) * halves));
      while (stack.length < top) stack.push(provider);
    }
    // A day with a little use must not look like a day with none.
    const largest = providers.toSorted(
      (a, b) => (column.byProvider.get(b) ?? 0) - (column.byProvider.get(a) ?? 0),
    )[0];
    if (stack.length === 0 && column.total > 0 && largest) stack.push(largest);
    return stack;
  });
  return Array.from({ length: height }, (_, row) => {
    const lower = (height - 1 - row) * 2;
    return stacks.map((stack): ChartCell => [stack[lower + 1] ?? null, stack[lower] ?? null]);
  });
}

/** As many column labels as fit under the chart without touching. */
export function chartLabels(columns: readonly ChartColumn[], slot: number, width: number) {
  let text = "";
  for (const [index, { label }] of columns.entries()) {
    const at = index * slot;
    const short = label.split(t(" to "))[0]!;
    if (at + short.length > width || (text !== "" && at < text.length + 3)) continue;
    text = text.padEnd(at) + short;
  }
  return text;
}
