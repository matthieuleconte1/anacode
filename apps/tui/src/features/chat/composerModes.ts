import type { RuntimeMode, ServerProvider } from "@t3tools/contracts";
import { t } from "../../ui/language.ts";

export const permissionChoices = [
  { id: "approval-required", label: "Supervised", detail: "Ask before commands and file changes." },
  {
    id: "auto-accept-edits",
    label: "Auto-accept edits",
    detail: "Auto-approve edits, ask before other actions.",
  },
  {
    id: "auto",
    label: "Auto",
    detail: "Supported providers approve routine actions; others still ask.",
  },
  { id: "full-access", label: "Full access", detail: "Allow commands and edits without prompts." },
] satisfies readonly { id: RuntimeMode; label: string; detail: string }[];

export function planModeProblem(
  provider: Pick<ServerProvider, "showInteractionModeToggle"> | null | undefined,
): string | null {
  if (!provider || provider.showInteractionModeToggle === false)
    return t("This provider does not support plan mode.");
  return null;
}

/** The order Shift+Tab walks through. Plan sits after edits, as in Claude Code. */
const MODE_CYCLE = [
  "approval-required",
  "auto-accept-edits",
  "plan",
  "auto",
  "full-access",
] as const;

/** The mode after this one. Plan keeps the access it had, so leaving it only changes the mode. */
export function nextComposerMode(current: {
  readonly runtimeMode: RuntimeMode | undefined;
  readonly plan: boolean;
  readonly planSupported: boolean;
}): RuntimeMode | "plan" {
  const at = MODE_CYCLE.indexOf(current.plan ? "plan" : (current.runtimeMode ?? "full-access"));
  const next = MODE_CYCLE[(at + 1) % MODE_CYCLE.length]!;
  return next === "plan" && !current.planSupported ? "auto" : next;
}
