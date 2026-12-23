import type {
  PullRequestAction,
  PullRequestDetail,
  PullRequestListEntry,
} from "@t3tools/contracts";
import { t } from "../../ui/language.ts";

const CHECKS = {
  passing: "checks pass",
  failing: "checks fail",
  pending: "checks running",
} as const;
const REVIEW: Record<string, string> = {
  approved: "approved",
  changes_requested: "changes requested",
  review_required: "needs review",
};

/** What a list row says after its number and title. */
export function pullRequestRowDetail(entry: PullRequestListEntry) {
  return [
    entry.isDraft ? t("draft") : entry.state === "open" ? null : t(entry.state),
    entry.author?.login ?? null,
    entry.checksState ? t(CHECKS[entry.checksState]) : null,
    entry.reviewDecision ? t(REVIEW[entry.reviewDecision] ?? "") : null,
    entry.mergeability === "conflicting" ? t("conflicts") : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface PullRequestActionChoice {
  readonly action: PullRequestAction;
  readonly label: string;
  /** Hard to take back, so it asks first. */
  readonly confirm?: string;
}

/** The actions both the host and this viewer can take, given the pull request's state. */
export function pullRequestActions(detail: PullRequestDetail): readonly PullRequestActionChoice[] {
  const allowed = (action: PullRequestAction) =>
    detail.capabilities.actions.includes(action) &&
    detail.viewerPermissions.actions.includes(action);
  const open = detail.state === "open";
  const choices: readonly (PullRequestActionChoice & { readonly when: boolean })[] = [
    {
      action: "merge",
      label: t("Merge"),
      when: open && !detail.isDraft,
      confirm: t`Merge #${detail.number} into ${detail.baseBranch}?`,
    },
    { action: "ready", label: t("Mark ready"), when: open && detail.isDraft },
    { action: "draft", label: t("Mark draft"), when: open && !detail.isDraft },
    { action: "update-branch", label: t("Update branch"), when: open },
    {
      action: "close",
      label: t("Close"),
      when: open,
      confirm: t`Close #${detail.number} without merging?`,
    },
    { action: "reopen", label: t("Reopen"), when: detail.state === "closed" },
  ];
  return choices
    .filter((choice) => choice.when && allowed(choice.action))
    .map(({ when: _when, ...choice }) => choice);
}
