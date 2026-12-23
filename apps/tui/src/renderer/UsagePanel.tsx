import { RegistryContext, useAtomValue } from "@effect/atom-react";
import type { ScrollBoxRenderable } from "@opentui/core";
import {
  USAGE_CONTRACT_VERSION,
  type UsageProviderKind,
  type UsageSummary,
  type UsageSummaryInput,
} from "@t3tools/contracts";
import { usageAccessReadsLabel } from "@t3tools/client-runtime/state/usage-access";
import {
  formatDayShort,
  formatPercent,
  formatTokens,
  formatUsd,
} from "@t3tools/shared/usageFormat";
import {
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  paceOf,
  paceRemainingPercent,
  remainingPercent,
} from "@t3tools/shared/usageLimits";
import { collectLimitNotices, formatResetsIn } from "@t3tools/shared/usageLimitsCopy";
import { isModelCostUnknown, mergeUsage, type MergedUsage } from "@t3tools/shared/usageMerge";
import {
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { TuiClient, TuiUsage } from "../connection/clientRuntime.ts";
import {
  chartCeiling,
  chartCells,
  chartLabels,
  driverColor,
  driverLabel,
  fitColumns,
  USAGE_PERIODS,
  USAGE_VIEWS,
  usageColumns,
  usageProviderDriver,
  usageProviderLabel,
  usageWindow,
  type UsageMetric,
  type UsageView,
} from "../features/usage/usageView.ts";
import { useUi } from "../ui/context.tsx";
import { useKeyLayer } from "../ui/keymap.ts";
import { Stack, Text } from "../ui/primitives.tsx";
import { EmptyState } from "../ui/StateMessage.tsx";
import { inlineTerminalText, truncateEnd } from "../ui/textLayout.ts";
import type { ThemeToken } from "../ui/theme.ts";
import { t } from "../ui/language.ts";

const DEFAULT_PERIOD = 2;
const CHART_HEIGHT = 9;
const MODELS_SHOWN = 12;
/** A scan this recent is shown again without reading every agent's history. */
const FRESH_MS = 60_000;

const errorText = (failure: unknown, fallback: string) =>
  failure instanceof Error && failure.message ? failure.message : fallback;

/** Limits of every account, and the tokens and API price of what every agent did. */
export function UsagePanel({
  client,
  ...props
}: {
  readonly client: TuiClient;
  readonly initialView: UsageView;
  readonly active: boolean;
  readonly width: number;
  readonly height: number;
  readonly onClose: () => void;
}) {
  if (client.usage) return <Usage usage={client.usage} {...props} />;
  return <NeedsNewerServer active={props.active} onClose={props.onClose} />;
}

function NeedsNewerServer({
  active,
  onClose,
}: {
  readonly active: boolean;
  readonly onClose: () => void;
}) {
  useKeyLayer("usage", { active, modal: true, bindings: { "usage.close": onClose } });
  return <EmptyState title={t("Usage needs a newer T3 Code server.")} />;
}

function Usage({
  usage,
  initialView,
  active,
  width,
  height,
  onClose,
}: {
  readonly usage: TuiUsage;
  readonly initialView: UsageView;
  readonly active: boolean;
  readonly width: number;
  readonly height: number;
  readonly onClose: () => void;
}) {
  const registry = useContext(RegistryContext);
  const [view, setView] = useState(initialView);
  const [period, setPeriod] = useState(DEFAULT_PERIOD);
  const [reads, setReads] = useState<
    ReadonlyMap<number, { readonly window: UsageSummaryInput; readonly summary: UsageSummary }>
  >(() => new Map());
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(0);
  const [now, setNow] = useState(Date.now);
  const scroll = useRef<ScrollBoxRenderable | null>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const track = async (work: () => Promise<void>, fallback: string) => {
    setBusy((count) => count + 1);
    setProblem(null);
    try {
      await work();
    } catch (failure) {
      if (open.current) setProblem(errorText(failure, fallback));
    } finally {
      if (open.current) {
        setBusy((count) => count - 1);
        // oxlint-disable-next-line effecttsgo/global-date -- Runs after the request, not while rendering.
        setNow(Date.now());
      }
    }
  };
  const readLimits = (fresh: boolean) =>
    track(() => usage.refreshLimits(registry, fresh), t("Could not refresh the limits."));
  const readHistory = (index: number, fresh: boolean) =>
    track(async () => {
      const window = usageWindow(USAGE_PERIODS[index]!.days);
      const show = (summary: UsageSummary) => {
        if (open.current) setReads((current) => new Map(current).set(index, { window, summary }));
      };
      if (!fresh) {
        const first = await usage.summary(registry, { ...window, provisional: true });
        show(first);
        if (!first.sources.some((source) => source.refreshing)) return;
      }
      show(
        await usage.summary(registry, {
          ...window,
          awaitRefresh: true,
          ...(fresh ? {} : { maxStaleMs: FRESH_MS }),
        }),
      );
    }, t("Could not read the usage."));
  const load = (nextView: UsageView, nextPeriod: number, fresh = false) => {
    if (nextView === "limits") void readLimits(fresh);
    else if (fresh || !reads.has(nextPeriod)) void readHistory(nextPeriod, fresh);
  };
  const loadFirst = useEffectEvent(() => load(initialView, DEFAULT_PERIOD));
  // oxlint-disable-next-line react/set-state-in-effect -- Opening the panel asks the server for the numbers.
  useEffect(() => loadFirst(), []);
  useEffect(() => {
    // oxlint-disable-next-line effecttsgo/global-timers, effecttsgo/global-date -- The countdowns tick while this is open.
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const showView = (next: UsageView) => {
    setView(next);
    scroll.current?.scrollTo(0);
    load(next, period);
  };
  const showPeriod = (index: number) => {
    setPeriod(index);
    load(view, index);
  };
  const step = (offset: number) => {
    const index = USAGE_VIEWS.findIndex((item) => item.id === view);
    showView(USAGE_VIEWS[(index + offset + USAGE_VIEWS.length) % USAGE_VIEWS.length]!.id);
  };
  const read = reads.get(period);
  const requests = read?.summary.accessRequests ?? [];
  useKeyLayer("usage", {
    active,
    modal: true,
    bindings: {
      "usage.close": onClose,
      "usage.nextView": () => step(1),
      "usage.previousView": () => step(-1),
      "usage.period": {
        enabled: view !== "limits",
        run: (key) => {
          const index = Number(key?.name) - 1;
          if (USAGE_PERIODS[index]) showPeriod(index);
        },
      },
      "usage.refresh": () => load(view, period, true),
      "usage.allow": {
        enabled: view !== "limits" && requests.length > 0,
        run: () =>
          track(async () => {
            await usage.allowAccess(registry, requests);
            await readHistory(period, true);
          }, t("Could not save this.")),
      },
      "usage.up": () => scroll.current?.scrollBy(-1),
      "usage.down": () => scroll.current?.scrollBy(1),
      "usage.pageUp": () => scroll.current?.scrollBy(-1, "viewport"),
      "usage.pageDown": () => scroll.current?.scrollBy(1, "viewport"),
    },
  });
  // One column for the scrollbar and one of air beside it.
  const inner = Math.max(20, width - 2);
  return (
    <Stack id="usage-panel" width="100%" height={height} flexDirection="column">
      <Stack height={1} flexShrink={0} flexDirection="row" gap={1}>
        {USAGE_VIEWS.map((item) => (
          <Choice
            key={item.id}
            id={`usage-${item.id}`}
            label={t(item.label)}
            chosen={item.id === view}
            onPress={() => showView(item.id)}
          />
        ))}
        <Text height={1} flexGrow={1} tone="muted" wrapMode="none" truncate>
          {busy > 0 ? t("  Reading...") : ""}
        </Text>
        {view === "limits"
          ? null
          : USAGE_PERIODS.map((item, index) => (
              <Choice
                key={item.days}
                id={`usage-${item.label}`}
                label={t(item.label)}
                chosen={index === period}
                onPress={() => showPeriod(index)}
              />
            ))}
      </Stack>
      <Stack height={1} flexShrink={0} />
      <scrollbox ref={scroll} flexGrow={1} width="100%" scrollX={false}>
        <Stack flexDirection="column" width={inner} flexShrink={0}>
          {problem ? (
            <Text height={1} tone="danger" wrapMode="none" truncate>
              {inlineTerminalText(problem)}
            </Text>
          ) : null}
          {view === "limits" ? (
            <Limits usage={usage} width={inner} now={now} busy={busy > 0} />
          ) : (
            <>
              {requests.length > 0 ? (
                <Stack flexDirection="column" flexShrink={0} paddingBottom={1}>
                  <Text wrapMode="word" tone="warning">
                    {t`Not counted yet: ${requests
                      .map(
                        (request) =>
                          `${driverLabel(request.driver)} (${usageAccessReadsLabel(request.driver).toLowerCase()})`,
                      )
                      .join(", ")}. Press A to let T3 Code read them.`}
                  </Text>
                </Stack>
              ) : null}
              {read ? (
                <History {...read} metric={view} width={inner} />
              ) : problem ? null : (
                <Text height={1} tone="muted">
                  {t("Reading what your agents did. The first time can take a while.")}
                </Text>
              )}
            </>
          )}
        </Stack>
      </scrollbox>
      <Stack height={1} flexShrink={0} />
      <Text height={1} flexShrink={0} tone="muted" wrapMode="none" truncate>
        {view === "limits"
          ? t("←→ view  ·  r refresh  ·  esc close")
          : t("←→ view  ·  1-4 period  ·  ↑↓ scroll  ·  r refresh  ·  esc close")}
      </Text>
    </Stack>
  );
}

function Choice({
  id,
  label,
  chosen,
  onPress,
}: {
  readonly id: string;
  readonly label: string;
  readonly chosen: boolean;
  readonly onPress: () => void;
}) {
  const { theme, capabilities } = useUi();
  return (
    <Text
      id={id}
      height={1}
      flexShrink={0}
      selectable={false}
      tone={chosen ? "selectedText" : "muted"}
      strong={chosen}
      {...(chosen && capabilities.color ? { bg: theme.accent, fg: theme.selectedText } : {})}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        onPress();
      }}
    >
      {capabilities.color || !chosen ? ` ${label} ` : `[${label}]`}
    </Text>
  );
}

interface Span {
  readonly text: string;
  readonly tone?: ThemeToken;
  readonly color?: string | undefined;
  readonly background?: string | undefined;
}

/** One row of text in several colors. */
function Spans({ spans }: { readonly spans: readonly Span[] }) {
  const { theme, capabilities } = useUi();
  return (
    <Text height={1} flexShrink={0} wrapMode="none">
      {spans.map((span, index) => (
        <span
          // oxlint-disable-next-line react/no-array-index-key -- A run has no identity but its place.
          key={index}
          {...(capabilities.color
            ? {
                fg: span.color ?? theme[span.tone ?? "text"],
                ...(span.background ? { bg: span.background } : {}),
              }
            : {})}
        >
          {span.text}
        </span>
      ))}
    </Text>
  );
}

const cell = (text: string, width: number, unicode: boolean) =>
  truncateEnd(inlineTerminalText(text), Math.max(0, width - 1), unicode).padEnd(Math.max(0, width));

function Heading({ children }: { readonly children: string }) {
  return (
    <Stack height={2} flexShrink={0} paddingTop={1}>
      <Text height={1} strong wrapMode="none">
        {children}
      </Text>
    </Stack>
  );
}

function Limits({
  usage,
  width,
  now,
  busy,
}: {
  readonly usage: TuiUsage;
  readonly width: number;
  readonly now: number;
  readonly busy: boolean;
}) {
  const { theme, capabilities } = useUi();
  const { unicode } = capabilities;
  const presentations = useAtomValue(usage.presentations);
  const pools = collectLimitPools(collectLimitAccounts(presentations), now).filter(
    (pool) => pool.windows.length > 0,
  );
  const notices = collectLimitNotices(presentations);
  const labelWidth = Math.min(26, Math.max(14, Math.floor(width * 0.25)));
  const resetWidth = 14;
  const barWidth = Math.max(6, width - labelWidth - 11 - resetWidth);
  // The shared text is a sentence when the time is up, which does not fit here.
  const resetText = (text: string) =>
    text.startsWith("↻") ? text.replace("↻", unicode ? "↻" : "in") : "now";
  const row = (
    key: string,
    label: string,
    color: string,
    left: number,
    even: number | null,
    fast: boolean,
    resets: string | null,
  ) => {
    const filled = Math.round((left / 100) * barWidth);
    const marker = even === null ? -1 : Math.min(barWidth - 1, Math.round((even / 100) * barWidth));
    const bar: Span[] = [];
    for (let at = 0; at < barWidth; at += 1) {
      const span: Span =
        at === marker
          ? {
              text: unicode ? "│" : "|",
              tone: "text",
              ...(at < filled ? { background: color } : {}),
            }
          : at < filled
            ? { text: unicode ? "█" : "#", color }
            : { text: unicode ? "░" : "-", tone: "border" };
      const last = bar.at(-1);
      if (last && at !== marker && at - 1 !== marker && last.text[0] === span.text)
        bar[bar.length - 1] = { ...last, text: last.text + span.text };
      else bar.push(span);
    }
    return (
      <Stack key={key} height={2} flexShrink={0}>
        <Spans
          spans={[
            { text: cell(`  ${label}`, labelWidth, unicode) },
            {
              text: t`${left}% left`.padStart(9).padEnd(11),
              tone: left <= 10 ? "danger" : fast ? "warning" : "text",
            },
            ...bar,
            { text: resets ? `  ${resetText(resets)}` : "", tone: "muted" },
          ]}
        />
      </Stack>
    );
  };
  return (
    <Stack flexDirection="column" flexShrink={0}>
      {pools.map((pool) => {
        const color = driverColor(pool.driver) ?? theme.text;
        const plan = pool.accounts.length === 1 ? pool.accounts[0]?.plan : undefined;
        return (
          <Stack key={pool.driver} flexDirection="column" flexShrink={0}>
            <Spans
              spans={[
                { text: unicode ? "● " : "* ", color },
                { text: driverLabel(pool.driver) },
                { text: plan ? `  ${inlineTerminalText(plan)}` : "", tone: "muted" },
              ]}
            />
            <Stack height={1} flexShrink={0} />
            {displayLimitWindows(pool).flatMap((window) => {
              const only = window.members.length === 1 ? window.members[0]!.window : null;
              const shared = row(
                window.id,
                window.label,
                color,
                Math.round(window.remainingPercent),
                window.paceRemainingPercent,
                window.pace === "ahead",
                only ? formatResetsIn(only, now, undefined, "refill") : null,
              );
              if (only) return [shared];
              return [
                shared,
                ...window.members.map(({ account, window: own }) =>
                  row(
                    `${window.id}:${account.key}`,
                    `  ${account.displayName ?? account.plan ?? t("Account")}`,
                    color,
                    remainingPercent(own),
                    paceRemainingPercent(own, now),
                    paceOf(own, now) === "ahead",
                    formatResetsIn(own, now, undefined, "refill"),
                  ),
                ),
              ];
            })}
          </Stack>
        );
      })}
      {pools.length === 0 ? (
        <Text height={1} tone="muted">
          {busy ? t("Reading the limits...") : t("No account reports its limits.")}
        </Text>
      ) : (
        <Text wrapMode="word" tone="muted">
          {t`${unicode ? "│" : "|"} is what would be left at a steady pace. A colored percentage means you are using it faster.`}
        </Text>
      )}
      {notices.map((notice) => (
        <Text key={notice} wrapMode="word" tone="muted">
          {inlineTerminalText(notice)}
        </Text>
      ))}
    </Stack>
  );
}

function History({
  window,
  summary,
  metric,
  width,
}: {
  readonly window: UsageSummaryInput;
  readonly summary: UsageSummary;
  readonly metric: UsageMetric;
  readonly width: number;
}) {
  const { theme, capabilities } = useUi();
  const { unicode } = capabilities;
  const merged = useMemo(
    () =>
      mergeUsage(
        // One server, so its id only has to be the same as itself.
        [{ environmentId: "server" as never, label: "", summary }],
        USAGE_CONTRACT_VERSION,
      ),
    [summary],
  );
  const cost = metric === "cost";
  const format = cost ? formatUsd : formatTokens;
  const valueOf = (item: { readonly costUsd: number; readonly totalTokens: number }) =>
    cost ? item.costUsd : item.totalTokens;
  const colorOf = (provider: UsageProviderKind) =>
    driverColor(usageProviderDriver(provider)) ?? theme.text;
  const providers = merged.providers
    .filter((item) => item.totalTokens > 0 || item.costUsd > 0)
    .toSorted((a, b) => valueOf(b) - valueOf(a));
  if (merged.contractMismatches.length > 0)
    return <EmptyState title={t("This server counts usage in another version of T3 Code.")} />;
  if (providers.length === 0)
    return (
      <Text height={1} tone="muted">
        {t("Nothing was used in this period.")}
      </Text>
    );
  const total = valueOf(merged);
  const models = merged.models.toSorted((a, b) => valueOf(b) - valueOf(a));
  const range = window.sinceTime
    ? t("the last 24 hours")
    : `${formatDayShort(window.sinceDay)} to ${formatDayShort(window.untilDay)}`;
  const nameWidth = Math.min(34, Math.max(16, Math.floor(width * 0.34)));
  const shareWidth = Math.max(4, width - nameWidth - 34);
  const table = (
    key: string,
    name: string,
    color: string | undefined,
    value: string,
    share: number,
    note: string,
  ) => {
    const filled = share > 0 ? Math.max(1, Math.round(share * shareWidth)) : 0;
    return (
      <Spans
        key={key}
        spans={[
          { text: color ? (unicode ? "■ " : "* ") : "  ", color },
          { text: cell(name, nameWidth, unicode) },
          { text: value.padStart(10) },
          { text: formatPercent(share).padStart(8), tone: "muted" },
          { text: "  " },
          { text: (unicode ? "━" : "=").repeat(filled), color: color ?? theme.accent },
          { text: " ".repeat(Math.max(0, shareWidth - filled)) },
          { text: `  ${note}`.slice(0, 12), tone: "muted" },
        ]}
      />
    );
  };
  const kinds: readonly (readonly [string, number])[] = cost
    ? [
        [t("Input"), merged.categoryCost.input],
        [t("Read from cache"), merged.categoryCost.cacheRead],
        [t("Written to cache"), merged.categoryCost.cacheWrite],
        [t("Output"), merged.categoryCost.output],
        [t("Not itemized"), merged.categoryCost.unsplit],
      ]
    : [
        [t("Input"), merged.uncachedInputTokens],
        [t("Read from cache"), merged.cachedInputTokens],
        [t("Written to cache"), merged.cacheCreationTokens],
        [t("Output"), merged.outputTokens],
      ];
  return (
    <Stack flexDirection="column" flexShrink={0}>
      <Spans
        spans={[
          { text: format(total) },
          { text: cost ? t(" at API prices") : t(" tokens"), tone: "muted" },
          { text: `, ${range}`, tone: "muted" },
        ]}
      />
      <Spans
        spans={[
          {
            text: cost
              ? t`Not billed on a subscription.${
                  merged.costQuality.cacheSavingsUsd > 0
                    ? t` The cache saved ${formatUsd(merged.costQuality.cacheSavingsUsd)}.`
                    : ""
                }`
              : t`${merged.sessions} conversations, ${formatUsd(merged.costUsd)} at API prices`,
            tone: "muted",
          },
        ]}
      />
      <Chart
        merged={merged}
        window={window}
        metric={metric}
        width={width}
        providers={providers.map((item) => item.provider)}
        format={format}
        colorOf={colorOf}
      />
      <Heading>{t("Agents")}</Heading>
      {providers.map((item) =>
        table(
          item.provider,
          usageProviderLabel(item.provider),
          colorOf(item.provider),
          format(valueOf(item)),
          cost ? item.costShare : item.tokenShare,
          cost ? formatTokens(item.totalTokens) : formatUsd(item.costUsd),
        ),
      )}
      <Heading>{t("Models")}</Heading>
      {models.slice(0, MODELS_SHOWN).map((item) => {
        const unknown = isModelCostUnknown(item);
        const price = unknown ? t("no price") : formatUsd(item.costUsd);
        return table(
          `${item.provider}:${item.model}`,
          item.model,
          colorOf(item.provider),
          cost ? price : formatTokens(item.totalTokens),
          cost ? item.costShare : item.tokenShare,
          cost ? formatTokens(item.totalTokens) : price,
        );
      })}
      {models.length > MODELS_SHOWN ? (
        <Text height={1} tone="muted">{t`  and ${models.length - MODELS_SHOWN} more`}</Text>
      ) : null}
      <Heading>{cost ? t("What it pays for") : t("Kinds of tokens")}</Heading>
      {kinds
        .filter(([, value]) => value > 0)
        .map(([name, value]) =>
          table(name, name, undefined, format(value), total > 0 ? value / total : 0, ""),
        )}
    </Stack>
  );
}

function Chart({
  merged,
  window,
  metric,
  width,
  providers,
  format,
  colorOf,
}: {
  readonly merged: MergedUsage;
  readonly window: UsageSummaryInput;
  readonly metric: UsageMetric;
  readonly width: number;
  readonly providers: readonly UsageProviderKind[];
  readonly format: (value: number) => string;
  readonly colorOf: (provider: UsageProviderKind) => string;
}): ReactNode {
  const { capabilities } = useUi();
  const { unicode } = capabilities;
  const [pointed, setPointed] = useState<number | null>(null);
  const axis = 9;
  const room = Math.max(10, width - axis - 2);
  const columns = fitColumns(usageColumns(merged, window, metric), room);
  // The gap after the last column may fall outside.
  const slot = Math.max(1, Math.floor((room + 1) / columns.length));
  const bar = slot > 1 ? slot - 1 : 1;
  const ceiling = chartCeiling(Math.max(...columns.map((column) => column.total)));
  const cells = chartCells(columns, providers, ceiling, CHART_HEIGHT);
  const middle = Math.floor(CHART_HEIGHT / 2);
  const entries = providers.map((provider): Span => ({
    text: `${unicode ? "■" : "*"} ${usageProviderLabel(provider)}  `,
    color: colorOf(provider),
  }));
  // The table below names every agent, so the ones that do not fit are left out here.
  const legend = entries.filter(
    (_, index) =>
      entries.slice(0, index + 1).reduce((sum, entry) => sum + entry.text.length, 0) <= width,
  );
  const shown = pointed === null ? undefined : columns[pointed];
  return (
    <Stack flexDirection="column" flexShrink={0} paddingTop={1}>
      <Spans
        spans={
          shown
            ? [
                { text: `${shown.label}  ` },
                { text: format(shown.total) },
                ...providers
                  .filter((provider) => (shown.byProvider.get(provider) ?? 0) > 0)
                  .map((provider) => ({
                    text: `  ${usageProviderLabel(provider)} ${format(shown.byProvider.get(provider) ?? 0)}`,
                    color: colorOf(provider),
                  })),
              ]
            : legend
        }
      />
      <Stack
        id="usage-chart"
        flexDirection="column"
        flexShrink={0}
        height={CHART_HEIGHT}
        onMouseMove={(event) => {
          const left = event.currentTarget?.screenX ?? 0;
          const index = Math.floor((event.x - left - axis - 2) / slot);
          setPointed(index >= 0 && index < columns.length ? index : null);
        }}
        onMouseOut={() => setPointed(null)}
      >
        {cells.map((row, index) => {
          const label = index === 0 ? format(ceiling) : index === middle ? format(ceiling / 2) : "";
          return (
            <Spans
              // oxlint-disable-next-line react/no-array-index-key -- A chart row is its height.
              key={index}
              spans={[
                { text: label.padStart(axis - 1), tone: "muted" },
                { text: unicode ? " │ " : " | ", tone: "border" },
                ...row.flatMap(([upper, lower]): Span[] => [
                  upper && lower
                    ? upper === lower
                      ? { text: (unicode ? "█" : "#").repeat(bar), color: colorOf(upper) }
                      : {
                          text: (unicode ? "▀" : "#").repeat(bar),
                          color: colorOf(upper),
                          background: colorOf(lower),
                        }
                    : lower
                      ? { text: (unicode ? "▄" : "_").repeat(bar), color: colorOf(lower) }
                      : { text: " ".repeat(bar) },
                  { text: " ".repeat(slot - bar) },
                ]),
              ]}
            />
          );
        })}
      </Stack>
      <Spans
        spans={[
          { text: `${"0".padStart(axis - 1)} `, tone: "muted" },
          {
            text: `${unicode ? "└" : "+"}${(unicode ? "─" : "-").repeat(columns.length * slot)}`,
            tone: "border",
          },
        ]}
      />
      <Spans
        spans={[{ text: " ".repeat(axis + 2) + chartLabels(columns, slot, room), tone: "muted" }]}
      />
    </Stack>
  );
}
