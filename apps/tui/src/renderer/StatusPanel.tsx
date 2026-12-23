import { useAtomValue } from "@effect/atom-react";
import type { TuiClient } from "../connection/clientRuntime.ts";
import type { TuiThread } from "../connection/models.ts";
import { permissionChoices } from "../features/chat/composerModes.ts";
import { formatContextUsage } from "../features/chat/contextUsage.ts";
import { useUi } from "../ui/context.tsx";
import { displayPath } from "../ui/displayPath.ts";
import { useKeyLayer } from "../ui/keymap.ts";
import { Stack, Text } from "../ui/primitives.tsx";
import { inlineTerminalText } from "../ui/textLayout.ts";
import type { ThemeToken } from "../ui/theme.ts";
import { TUI_VERSION } from "../version.ts";
import { dateLocale, t } from "../ui/language.ts";

const LABEL_WIDTH = 14;
const METER_WIDTH = 20;

function Row({
  label,
  value,
  tone = "text",
}: {
  readonly label: string;
  readonly value: string;
  readonly tone?: ThemeToken;
}) {
  return (
    <Stack height={1} flexShrink={0} flexDirection="row">
      <Text height={1} width={LABEL_WIDTH} flexShrink={0} tone="muted">
        {label}
      </Text>
      <Text
        height={1}
        flexGrow={1}
        flexShrink={1}
        minWidth={0}
        tone={tone}
        wrapMode="none"
        truncate
      >
        {inlineTerminalText(value)}
      </Text>
    </Stack>
  );
}

/** A share of a limit that is used up, as a bar and a number. */
function Meter({
  label,
  percent,
  note,
}: {
  readonly label: string;
  readonly percent: number;
  readonly note: string;
}) {
  const { capabilities } = useUi();
  const used = Math.max(0, Math.min(100, percent));
  const filled = Math.round((used / 100) * METER_WIDTH);
  const tone: ThemeToken = used >= 90 ? "danger" : used >= 70 ? "warning" : "success";
  return (
    <Stack height={1} flexShrink={0} flexDirection="row">
      <Text height={1} width={LABEL_WIDTH} flexShrink={0} tone="muted" wrapMode="none" truncate>
        {inlineTerminalText(label)}
      </Text>
      <Text height={1} flexShrink={0} tone={tone}>
        {(capabilities.unicode ? "■" : "#").repeat(filled)}
      </Text>
      <Text height={1} flexShrink={0} tone="border">
        {(capabilities.unicode ? "■" : "-").repeat(METER_WIDTH - filled)}
      </Text>
      <Text height={1} flexGrow={1} flexShrink={1} minWidth={0} wrapMode="none" truncate>
        {t`  ${Math.round(used)}% used${note}`}
      </Text>
    </Stack>
  );
}

const resetsAt = (value: string | null | undefined) => {
  if (!value) return "";
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) return "";
  return t` · resets ${time.toLocaleString(dateLocale(), {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  })}`;
};

/** What `/status`, `/usage`, `/cost`, and `/context` all want to know. */
export function StatusPanel({
  client,
  thread,
  cwd,
  active,
  onClose,
}: {
  readonly client: TuiClient;
  readonly thread: TuiThread | null;
  readonly cwd: string | null;
  readonly active: boolean;
  readonly onClose: () => void;
}) {
  const catalog = useAtomValue(client.providers);
  const connection = useAtomValue(client.connection);
  const provider = catalog.providers.find(
    (item) => item.instanceId === thread?.modelSelection.instanceId,
  );
  const model = provider?.models.find((item) => item.slug === thread?.modelSelection.model);
  useKeyLayer("contextMenu", { active, modal: true, bindings: { "contextMenu.close": onClose } });
  const account = provider
    ? [provider.auth.label ?? provider.auth.type, provider.auth.email].filter(Boolean).join(" · ")
    : "";
  const limits = provider?.usageLimits;
  return (
    <Stack id="status-panel" width="100%" height="100%" flexDirection="column" paddingTop={1}>
      <Row label="Anacode" value={TUI_VERSION} />
      <Row
        label={t("Server")}
        value={`${client.label}${connection.phase === "connected" ? "" : ` (${connection.phase})`}`}
        tone={connection.phase === "connected" ? "text" : "warning"}
      />
      {cwd ? <Row label={t("Folder")} value={displayPath(cwd)} /> : null}
      <Stack height={1} flexShrink={0} />
      {provider ? (
        <Row label={t("Provider")} value={provider.displayName ?? provider.instanceId} />
      ) : null}
      {account ? <Row label={t("Account")} value={account} /> : null}
      {thread ? (
        <Row label={t("Model")} value={model?.name ?? thread.modelSelection.model} />
      ) : null}
      {thread ? (
        <Row
          label={t("Permissions")}
          value={t(
            permissionChoices.find((choice) => choice.id === thread.runtimeMode)?.label ??
              thread.runtimeMode,
          )}
        />
      ) : null}
      <Stack height={1} flexShrink={0} />
      {thread?.contextUsage?.percent != null ? (
        <Meter
          label={t("Context")}
          percent={thread.contextUsage.percent}
          note={` · ${formatContextUsage(thread.contextUsage)}`}
        />
      ) : thread?.contextUsage ? (
        <Row label={t("Context")} value={formatContextUsage(thread.contextUsage)} />
      ) : null}
      {limits?.windows.map((window) => (
        <Meter
          key={window.id}
          label={window.label}
          percent={window.usedPercent}
          note={resetsAt(window.resetsAt)}
        />
      ))}
      {provider && !limits?.windows.length ? (
        <Text height={1} tone="muted" wrapMode="none" truncate>
          {t("This provider has not reported its limits.")}
        </Text>
      ) : null}
    </Stack>
  );
}
