import { useEffect } from "react";
import { cursorChoice, CURSORS, DEFAULT_CURSOR } from "../ui/cursor.ts";
import { CommandPalette } from "./CommandPalette.tsx";
import { useThemeControl } from "./ThemeRoot.tsx";
import { t } from "../ui/language.ts";

/** The search field shows each shape while the selection moves. Esc keeps the saved one. */
export function CursorPicker({
  active,
  height,
  onClose,
}: {
  readonly active: boolean;
  readonly height: number;
  readonly onClose: () => void;
}) {
  const { cursor, previewCursor, saveCursor } = useThemeControl();
  useEffect(() => () => previewCursor(null), [previewCursor]);
  return (
    <CommandPalette
      items={CURSORS.map(({ id, label }) => ({
        id,
        label: t(label),
        detail: id === DEFAULT_CURSOR.id ? t("Default") : "",
        current: id === cursor.id,
      }))}
      initialId={cursor.id}
      height={height}
      active={active}
      placeholder={t("Search")}
      onHighlight={(id) => previewCursor(id ? cursorChoice(id) : null)}
      onChoose={(id) => {
        saveCursor(cursorChoice(id));
        onClose();
      }}
      onClose={onClose}
    />
  );
}
