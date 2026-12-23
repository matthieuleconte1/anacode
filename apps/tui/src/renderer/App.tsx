import { useEffect, useRef, useState } from "react";

import { AppShell, type AppShellProps, type LaunchIntent } from "./AppShell.tsx";
import type { TuiClient } from "../connection/clientRuntime.ts";
import { FACES, type Face } from "../ui/face.ts";
import { useKeyLayer } from "../ui/keymap.ts";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Stack, Text } from "../ui/primitives.tsx";
import { t } from "../ui/language.ts";

export interface AppProps {
  readonly onInterrupt: () => void;
  readonly client: TuiClient;
  readonly onConversationChange?: AppShellProps["onConversationChange"];
  /** What the command line asked for. Without it the app starts where it was left. */
  readonly launch?: LaunchIntent;
}

/** How long the second press of Ctrl+C or Ctrl+D may take. */
const EXIT_PRESS_MS = 2_000;

export function App({ onInterrupt, client, onConversationChange, launch }: AppProps) {
  const [face, setFace] = useState<Face>(launch?.face ?? "anacode");
  const [confirming, setConfirming] = useState(false);
  const [selection, setSelection] = useState<"cancel" | "quit">("cancel");
  const [unsentNotes, setUnsentNotes] = useState<string | null>(null);
  const closeConfirmation = () => {
    setConfirming(false);
    setSelection("cancel");
    setExitKey(null);
  };
  const confirm = () => {
    if (selection === "quit") onInterrupt();
    else closeConfirmation();
  };
  const switchSelection = () =>
    setSelection((current) => (current === "cancel" ? "quit" : "cancel"));
  const dialogRows = unsentNotes ? 4 : 3;
  const [exitKey, setExitKey] = useState<string | null>(null);
  const exitTimer = useRef<NodeJS.Timeout | null>(null);
  useEffect(
    () => () => {
      if (exitTimer.current) clearTimeout(exitTimer.current);
    },
    [],
  );
  /** Agents keep running on the server, so only unsent notes are worth a question. */
  const exit = () => {
    if (unsentNotes && !confirming) setConfirming(true);
    else onInterrupt();
  };
  useKeyLayer("app", {
    bindings: {
      "app.quit": (key) => {
        // From the palette, or with the question already open, there is nothing to press twice.
        if (!key || confirming || exitKey) {
          exit();
          return;
        }
        setExitKey(key.name === "d" ? "Ctrl+D" : "Ctrl+C");
        // @effect-diagnostics-next-line globalTimers:off - Cleared on unmount.
        exitTimer.current = setTimeout(() => setExitKey(null), EXIT_PRESS_MS);
      },
    },
  });
  useKeyLayer("quit", {
    active: confirming,
    modal: true,
    bindings: {
      "quit.confirm": onInterrupt,
      "quit.cancel": closeConfirmation,
      "quit.switch": switchSelection,
      "quit.activate": confirm,
    },
  });

  return (
    <Stack width="100%" height="100%">
      <AppShell
        client={client}
        face={face}
        onFaceChange={setFace}
        initialRoute={launch ? "home" : "projects"}
        {...(launch ? { launch } : {})}
        exitHint={exitKey ? t`Press ${exitKey} again to exit` : null}
        onExit={exit}
        {...(onConversationChange ? { onConversationChange } : {})}
        active={!confirming}
        onUnsentNotesChange={setUnsentNotes}
      />
      {confirming ? (
        <Dialog
          id="exit-confirmation"
          title={t`Exit ${FACES[face].name}?`}
          width={60}
          height={dialogRows * 2 - 1 + 2}
          gap={1}
        >
          <Text height={1} wrapMode="none" truncate>
            {t("Your agents keep running on the server.")}
          </Text>
          {unsentNotes ? (
            <Text height={1} tone="warning" wrapMode="none" truncate>
              {t`Unsent review notes will be lost: ${unsentNotes}.`}
            </Text>
          ) : null}
          <Text height={1} tone="muted" wrapMode="none" truncate>
            {t("Are you sure you want to exit?")}
          </Text>
          <Stack height={1} flexDirection="row" gap={1}>
            <Button
              id="exit-confirm-cancel"
              label={t("Cancel")}
              flexGrow={1}
              flexShrink={1}
              minWidth={0}
              focused={selection === "cancel"}
              onPress={closeConfirmation}
            />
            <Button
              id="exit-confirm-quit"
              label={t("Exit")}
              flexGrow={1}
              flexShrink={1}
              minWidth={0}
              focused={selection === "quit"}
              onPress={onInterrupt}
            />
          </Stack>
        </Dialog>
      ) : null}
    </Stack>
  );
}
