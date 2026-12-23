import { RegistryContext } from "@effect/atom-react";
import { decodePasteBytes } from "@opentui/core";
import { usePaste } from "@opentui/react";
import {
  secretRequestAnswerInput,
  secretRequestFailureMessage,
  secretRequestInputs,
  secretRequestLink,
  secretRequestPrivacyNote,
  secretRequestValue,
} from "@t3tools/client-runtime/secret-request";
import { useContext, useState } from "react";
import stringWidth from "string-width";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import type { TuiSecretRequest } from "../../connection/models.ts";
import { Button } from "../../ui/Button.tsx";
import { mix } from "../../ui/color.ts";
import { useThemeColor, useUi } from "../../ui/context.tsx";
import { openBrowser } from "../../platform/browser.ts";
import { useKeyLayer } from "../../ui/keymap.ts";
import { barBorderCharacters } from "../../ui/Panel.tsx";
import { Stack, Text } from "../../ui/primitives.tsx";
import { truncateStart } from "../../ui/displayPath.ts";
import { inlineTerminalText, truncateEnd, wrapTerminalWords } from "../../ui/textLayout.ts";
import { t } from "../../ui/language.ts";

/** Columns before the text: the line, then a gap. */
const INSET = 3;
/** Fields stop growing here, so on a wide screen they still read as fields. */
const FIELD_MAX = 56;
const CARETS = { block: "█", line: "▏", underline: "▁" } as const;

const contentWidth = (width: number) => Math.max(1, width - INSET - 2);
const reasonLines = (request: TuiSecretRequest, width: number) =>
  wrapTerminalWords(request.reason, contentWidth(width)).slice(0, 4);
const noteLines = (note: string, width: number) =>
  wrapTerminalWords(note, contentWidth(width)).slice(0, 2);

/** Rows the form takes when nothing has to be left out. */
export function secretFormHeight(request: TuiSecretRequest, width: number) {
  return (
    reasonLines(request, width).length +
    noteLines(secretRequestPrivacyNote(request), width).length +
    secretRequestInputs(request).length * 2 +
    7
  );
}

/** Shares out the rows. The fields and the buttons come first; spacing is what gives way. */
function formRows(height: number, fields: number, reason: number, wantedNote: number) {
  const shown = Math.max(1, Math.min(fields, height - 2));
  let left = Math.max(0, height - 2 - shown);
  const take = (wanted: number) => {
    const rows = left >= wanted ? wanted : 0;
    left -= rows;
    return rows;
  };
  const note = Math.min(left, wantedNote);
  left -= note;
  const reasonRows = Math.min(left, reason);
  left -= reasonRows;
  return {
    fields: shown,
    note,
    reason: reasonRows,
    fieldGap: take(shown - 1) > 0 ? 1 : 0,
    beforeFields: take(1),
    top: take(1),
    beforeNote: take(1),
    footerPadding: take(2) / 2,
    bottom: take(1),
  };
}

/**
 * Asks for the values the agent needs. They stay in this component's state and never reach the
 * draft or the saved session. A secret one never reaches a frame either: only its length is drawn.
 */
export function SecretRequestForm({
  request,
  client,
  active,
  width,
  height,
  onFocus,
  onBack,
}: {
  readonly request: TuiSecretRequest;
  readonly client: TuiClient;
  readonly active: boolean;
  readonly width: number;
  readonly height: number;
  /** Clicked while the keyboard was elsewhere. */
  readonly onFocus: () => void;
  readonly onBack: () => void;
}) {
  const registry = useContext(RegistryContext);
  const { capabilities, cursor: textCursor, theme } = useUi();
  const [values, setValues] = useState<Readonly<Record<string, string>>>({});
  const [cursor, setCursor] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputs = secretRequestInputs(request);
  const input = inputs[cursor]!;
  const link = secretRequestLink(request);
  const edit = (change: (current: string) => string) =>
    setValues((current) => ({
      ...current,
      [input.key]: change(secretRequestValue(current, input.key)),
    }));
  const answer = (answerValue: Parameters<typeof secretRequestAnswerInput>[1]) => {
    const reply = secretRequestAnswerInput(request, answerValue);
    if (!reply || sending) return;
    setSending(true);
    setError(null);
    client.answerSecretRequest(registry, reply).then(
      () => setValues({}),
      (failure: unknown) => {
        setSending(false);
        setError(secretRequestFailureMessage(failure));
      },
    );
  };
  const reply = { type: "save", values } as const;
  const ready = secretRequestAnswerInput(request, reply) !== null;
  const move = (offset: number) =>
    setCursor((current) => (current + offset + inputs.length) % inputs.length);
  /** Enter walks down the fields, and saves from the last one once nothing is missing. */
  const advance = () => (cursor < inputs.length - 1 ? move(1) : save());
  const save = () => {
    if (ready) return answer(reply);
    const missing = inputs.findIndex(
      (item) => !item.optional && !secretRequestValue(values, item.key).trim(),
    );
    if (missing >= 0) setCursor(missing);
  };
  const openLink = () => {
    if (!link) return;
    openBrowser(link.href).then(
      (opened) => setStatus(opened ? t`Opened ${link.host}` : link.href),
      () => setStatus(link.href),
    );
  };
  usePaste((event) => {
    if (!active || sending) return;
    event.preventDefault();
    event.stopPropagation();
    edit((current) => current + decodePasteBytes(event.bytes).replace(/[\r\n]+$/u, ""));
  });
  useKeyLayer("secret", {
    active,
    typing: true,
    raw: (key) => {
      if (sending) return false;
      if (key.name === "backspace") {
        edit((current) => current.slice(0, -1));
        return true;
      }
      if (key.ctrl && key.name === "u") {
        edit(() => "");
        return true;
      }
      if (key.ctrl || key.meta || key.name === "return" || key.name === "escape") return false;
      const text = key.sequence;
      const isControl = [...text].some((character) => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127;
      });
      if (text.length === 0 || isControl) return false;
      edit((current) => current + text);
      return true;
    },
    bindings: {
      "secret.save": {
        enabled: !sending,
        run: advance,
      },
      "secret.next": { enabled: !sending && inputs.length > 1, run: () => move(1) },
      "secret.previous": { enabled: !sending && inputs.length > 1, run: () => move(-1) },
      "secret.openLink": { enabled: link !== null, run: openLink },
      "secret.decline": {
        enabled: !sending,
        run: () => answer({ type: "decline" }),
      },
      "secret.back": onBack,
    },
  });
  const reason = reasonLines(request, width);
  const note = noteLines(error ?? status ?? secretRequestPrivacyNote(request), width);
  const rows = formRows(height, inputs.length, reason.length, note.length);
  const firstField = Math.max(0, Math.min(cursor - rows.fields + 1, inputs.length - rows.fields));
  const inner = contentWidth(width);
  const labels = inputs.map(
    (item) => `${inlineTerminalText(item.label)}${item.optional ? t(" (optional)") : ""}`,
  );
  const labelWidth =
    request.fields === undefined
      ? 0
      : Math.min(Math.floor(inner / 2), Math.max(...labels.map((label) => stringWidth(label))) + 3);
  const fieldWidth = Math.max(3, Math.min(FIELD_MAX, inner - labelWidth));
  // One column on each side, and one for the caret.
  const valueWidth = Math.max(1, fieldWidth - 3);
  const caret = capabilities.unicode ? CARETS[textCursor.style.style] : "_";
  const line = useThemeColor(active ? "accent" : "warning");
  const fill = (color: string) => (capabilities.color ? { backgroundColor: color } : {});
  const hints: readonly (readonly [keys: string, label: string])[] = active
    ? [
        [t("enter"), cursor < inputs.length - 1 ? t("next") : t("save")],
        ...(inputs.length > 1 ? [["tab", t("switch field")] as const] : []),
        ["ctrl+d", t("decline")],
      ]
    : [[t("esc"), t("answer")]];
  const hintWidth = hints.reduce((total, hint) => total + hint.join(" ").length + 2, -2);
  const linkHint = link ? t`open ${link.host}` : "";
  const linkFits = link !== null && inner >= stringWidth(linkHint) + 24;
  const title = `△ ${inlineTerminalText(request.label)}`;
  return (
    <Stack
      id="inline-secret"
      width="100%"
      height={height}
      flexShrink={0}
      flexDirection="column"
      overflow="hidden"
      border={["left"]}
      customBorderChars={{
        ...barBorderCharacters,
        vertical: capabilities.unicode ? "┃" : "|",
      }}
      {...(line ? { borderColor: line } : {})}
      onMouseDown={(event) => {
        if (event.button !== 0 || active) return;
        event.preventDefault();
        event.stopPropagation();
        onFocus();
      }}
    >
      <Stack
        flexDirection="column"
        flexGrow={1}
        minHeight={0}
        width="100%"
        paddingLeft={INSET - 1}
        paddingRight={2}
        paddingTop={rows.top}
        {...fill(theme.panel)}
      >
        <Stack height={1} flexShrink={0} flexDirection="row" gap={2}>
          <Text height={1} flexGrow={1} minWidth={0} wrapMode="none" truncate strong>
            {title}
          </Text>
          {linkFits ? (
            <Stack
              id="secret-link"
              height={1}
              flexShrink={0}
              flexDirection="row"
              gap={1}
              onMouseDown={(event) => {
                if (!active || event.button !== 0) return;
                event.stopPropagation();
                openLink();
              }}
            >
              <Hint keys="ctrl+o" label={linkHint} />
            </Stack>
          ) : null}
        </Stack>
        {rows.reason > 0 ? (
          <Text height={rows.reason} flexShrink={0} wrapMode="none" tone="muted">
            {reason.slice(0, rows.reason).join("\n")}
          </Text>
        ) : null}
        <Stack
          flexDirection="column"
          flexShrink={0}
          marginTop={rows.beforeFields}
          gap={rows.fieldGap}
        >
          {inputs.slice(firstField, firstField + rows.fields).map((item, row) => {
            const index = firstField + row;
            const current = index === cursor && active;
            const value = secretRequestValue(values, item.key);
            const shown = item.secret
              ? (capabilities.unicode ? "•" : "*").repeat(Math.min(value.length, valueWidth))
              : truncateStart(inlineTerminalText(value), valueWidth, capabilities.unicode);
            const hint = truncateEnd(
              inlineTerminalText(item.placeholder),
              valueWidth,
              capabilities.unicode,
            );
            return (
              <Stack
                key={item.key}
                height={1}
                flexShrink={0}
                flexDirection="row"
                onMouseDown={(event) => {
                  if (event.button === 0 && !sending) setCursor(index);
                }}
              >
                {labelWidth > 0 ? (
                  <Text
                    width={labelWidth}
                    height={1}
                    flexShrink={0}
                    wrapMode="none"
                    strong={current}
                    tone={current ? "text" : "muted"}
                  >
                    {truncateEnd(labels[index]!, labelWidth - 1, capabilities.unicode)}
                  </Text>
                ) : null}
                <Stack
                  id={`secret-field-${index}`}
                  width={fieldWidth}
                  height={1}
                  flexShrink={0}
                  flexDirection="row"
                  {...fill(current ? mix(theme.element, theme.text, 0.12) : theme.element)}
                >
                  <Text height={1} flexShrink={0} wrapMode="none">
                    {`${current && !capabilities.color ? ">" : " "}${shown}${current && !sending ? caret : ""}`}
                  </Text>
                  {value ? null : (
                    <Text height={1} flexGrow={1} minWidth={0} wrapMode="none" tone="muted" dim>
                      {hint}
                    </Text>
                  )}
                </Stack>
              </Stack>
            );
          })}
        </Stack>
        {rows.note > 0 ? (
          <Text
            marginTop={rows.beforeNote}
            height={rows.note}
            flexShrink={0}
            wrapMode="none"
            tone={error ? "danger" : "muted"}
            dim={!error}
          >
            {note.slice(0, rows.note).join("\n")}
          </Text>
        ) : null}
      </Stack>
      <Stack
        height={1 + rows.footerPadding * 2}
        width="100%"
        flexShrink={0}
        flexDirection="row"
        gap={1}
        paddingLeft={INSET - 1}
        paddingRight={2}
        paddingTop={rows.footerPadding}
        {...fill(mix(theme.panel, theme.background, 0.5))}
      >
        <Button
          id="secret-save"
          label={sending ? t("[ Saving... ]") : t("[ Save ]")}
          focused={ready && !sending}
          disabled={!ready || sending}
          onPress={save}
          {...(ready || sending ? {} : fill(theme.element))}
        />
        <Button
          id="secret-decline"
          label={t("[ Decline ]")}
          disabled={sending}
          tone="text"
          {...fill(theme.element)}
          onPress={() => answer({ type: "decline" })}
        />
        <Stack flexGrow={1} height={1} />
        {!sending && inner >= hintWidth + 22 ? (
          <Stack height={1} flexShrink={0} flexDirection="row" gap={2}>
            {hints.map(([keys, label]) => (
              <Stack key={keys} height={1} flexShrink={0} flexDirection="row" gap={1}>
                <Hint keys={keys} label={label} />
              </Stack>
            ))}
          </Stack>
        ) : null}
      </Stack>
    </Stack>
  );
}

function Hint({ keys, label }: { readonly keys: string; readonly label: string }) {
  return (
    <>
      <Text height={1} flexShrink={0} wrapMode="none" selectable={false}>
        {keys}
      </Text>
      <Text height={1} flexShrink={0} wrapMode="none" selectable={false} tone="muted">
        {label}
      </Text>
    </>
  );
}
