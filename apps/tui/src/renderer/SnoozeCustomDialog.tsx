import { useState } from "react";
import { parseCustomSnooze } from "../app/threadShelves.ts";
import { useKeyLayer } from "../ui/keymap.ts";
import { Dialog } from "../ui/Dialog.tsx";
import { FormInput } from "../ui/FormField.tsx";
import { Text } from "../ui/primitives.tsx";
import { dateLocale, t } from "../ui/language.ts";

/** Asks for a wake time as a duration or a local time, and shows what it means before committing. */
export function SnoozeCustomDialog({
  count,
  onSnooze,
  onClose,
}: {
  readonly count: number;
  readonly onSnooze: (until: string) => void;
  readonly onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [rejected, setRejected] = useState(false);
  const until = parseCustomSnooze(text, new Date());
  useKeyLayer("rename", {
    modal: true,
    typing: true,
    context: t("Snooze"),
    bindings: {
      "rename.close": { label: t("Cancel"), run: onClose },
      "rename.confirm": {
        label: t("Snooze"),
        title: t("Snooze until this time"),
        run: () => {
          if (until) onSnooze(until);
          else setRejected(true);
        },
      },
    },
  });
  return (
    <Dialog
      id="snooze-custom-dialog"
      title={count > 1 ? t`Snooze ${count} threads` : t("Snooze thread")}
      width={56}
      height={8}
      gap={1}
      paddingTop={1}
    >
      <FormInput
        id="snooze-custom-input"
        width="100%"
        value={text}
        placeholder={t("90m, 2h, 3d, 18:30, or 2026-11-05 09:00")}
        focused
        onInput={(value) => {
          setText(value);
          setRejected(false);
        }}
      />
      <Text
        height={1}
        wrapMode="none"
        truncate
        tone={until ? "muted" : rejected ? "danger" : "muted"}
      >
        {until
          ? t`Wakes ${new Date(until).toLocaleString(dateLocale(), {
              weekday: "short",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}`
          : rejected
            ? t("Enter a future time, such as 2h or 18:30.")
            : t("A duration, or a time on your clock.")}
      </Text>
    </Dialog>
  );
}
