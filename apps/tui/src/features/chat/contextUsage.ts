import {
  deriveLatestContextWindowSnapshot,
  latestProviderTurnTokenUsage,
} from "@t3tools/client-runtime/state/context-window";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts";
import type { TuiContextUsage } from "../../connection/models.ts";

/** How full the active provider thread's context is, when the provider reports it. */
export function deriveContextUsage(
  projection: OrchestrationV2ThreadProjection,
): TuiContextUsage | null {
  const active = projection.providerThreads.find(
    (thread) => thread.id === projection.thread.activeProviderThreadId,
  );
  const usage = deriveLatestContextWindowSnapshot(
    projection.visibleTurnItems,
    latestProviderTurnTokenUsage(projection.providerTurns, projection, active),
    active,
  );
  if (!usage) return null;
  return {
    usedTokens: usage.usedTokens,
    maxTokens: usage.maxTokens ?? null,
    percent: usage.usedPercentage === null ? null : Math.round(usage.usedPercentage),
  };
}

export function formatTokens(value: number) {
  if (value < 1_000) return `${value}`;
  if (value < 10_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/u, "")}k`;
  if (value < 1_000_000) return `${Math.round(value / 1_000)}k`;
  return `${(value / 1_000_000).toFixed(1).replace(/\.0$/u, "")}m`;
}

/** How much of the model's memory this thread uses, such as `48k (24%)`. */
export function formatContextUsage(usage: TuiContextUsage) {
  const tokens = formatTokens(usage.usedTokens);
  return usage.percent === null ? tokens : `${tokens} (${usage.percent}%)`;
}
