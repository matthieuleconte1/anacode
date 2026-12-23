import type { ThreadId } from "@t3tools/contracts";
import type {
  ThreadPendingApproval,
  ThreadPendingUserInput,
} from "@t3tools/client-runtime/state/thread-requests";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import type { TuiSecretRequest } from "../../connection/models.ts";
import { useUi } from "../../ui/context.tsx";
import { inlineTerminalText } from "../../ui/textLayout.ts";
import { Panel } from "../../ui/Panel.tsx";
import { Approval, Questions } from "../RequestsPanel.tsx";
import { SecretRequestForm } from "./SecretRequestForm.tsx";
import { t } from "../../ui/language.ts";

const APPROVAL_KINDS: { readonly [kind: string]: string } = {
  command: "run a command",
  "file-read": "read a file",
  "file-change": "change files",
};

const PLAIN_REQUESTS: { readonly [kind: string]: string } = {
  command: "run this on the computer",
  "file-read": "read this file",
  "file-change": "change this file",
};

/** The approval, question, or secret request the agent is waiting on, docked above the composer. */
export function RequestDock({
  approval,
  question,
  secret,
  focused,
  active,
  client,
  threadId,
  cwd,
  width,
  height,
  onFocus,
  onBack,
}: {
  readonly approval: ThreadPendingApproval | undefined;
  readonly question: ThreadPendingUserInput | undefined;
  readonly secret?: TuiSecretRequest | undefined;
  readonly focused: boolean;
  readonly active: boolean;
  readonly client: TuiClient;
  readonly threadId: ThreadId;
  readonly cwd: string | null;
  readonly width: number;
  readonly height: number;
  readonly onFocus: () => void;
  readonly onBack: () => void;
}) {
  const attenna = useUi().face === "attenna";
  if (!approval && !question)
    return secret ? (
      <SecretRequestForm
        key={secret.id}
        request={secret}
        client={client}
        active={active && focused}
        width={width}
        height={height}
        onFocus={() => {
          if (active) onFocus();
        }}
        onBack={onBack}
      />
    ) : null;
  const heading = attenna
    ? approval
      ? t`Can I ${inlineTerminalText(approval.appName ? t`use ${approval.appName}` : t(PLAIN_REQUESTS[approval.requestKind] ?? "do this"))}?`
      : t("One question")
    : approval
      ? t`△ Permission required: ${inlineTerminalText(approval.appName ?? t(APPROVAL_KINDS[approval.requestKind] ?? approval.requestKind))}`
      : t("? Question");
  return (
    <Panel
      id={approval ? "inline-approval" : "inline-question"}
      title={heading}
      {...(focused ? {} : { titleHint: t("esc answer") })}
      bar={approval ? "warning" : "accent"}
      height={height}
      flexShrink={0}
      width="100%"
      flexDirection="column"
      paddingTop={1}
      borderTone={focused ? "borderFocused" : "warning"}
      onMouseDown={(event) => {
        if (!active || event.button !== 0 || focused) return;
        event.preventDefault();
        event.stopPropagation();
        onFocus();
      }}
    >
      {approval ? (
        <Approval
          key={approval.requestId}
          request={approval}
          client={client}
          threadId={threadId}
          cwd={cwd}
          active={active && focused}
          width={Math.max(1, width - 4)}
          height={height - 3}
          onBack={onBack}
        />
      ) : question ? (
        <Questions
          key={question.requestId}
          request={question}
          client={client}
          threadId={threadId}
          active={active && focused}
          width={Math.max(1, width - 4)}
          height={height - 3}
          onBack={onBack}
        />
      ) : null}
    </Panel>
  );
}
