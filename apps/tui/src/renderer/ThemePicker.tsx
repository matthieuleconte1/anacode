import { useEffect } from "react";
import { useKeyLayer } from "../ui/keymap.ts";
import { DEFAULT_THEME_NAME, isThemeName, THEME_MODES, THEME_NAMES } from "../ui/theme.ts";
import { CommandPalette } from "./CommandPalette.tsx";
import { useThemeControl } from "./ThemeRoot.tsx";
import { t } from "../ui/language.ts";

/** Moving the selection previews the theme live. Esc puts the saved theme back. */
export function ThemePicker({
  active,
  height,
  onClose,
}: {
  readonly active: boolean;
  readonly height: number;
  readonly onClose: () => void;
}) {
  const { name, mode, resolved, preview, save, saveMode } = useThemeControl();
  useEffect(() => () => preview(null), [preview]);
  useKeyLayer("theme", {
    active,
    bindings: {
      "theme.mode": () => {
        const index = THEME_MODES.findIndex((choice) => choice.id === mode);
        saveMode(THEME_MODES[(index + 1) % THEME_MODES.length]!.id);
      },
    },
  });
  const modeLabel = t(THEME_MODES.find((choice) => choice.id === mode)!.label);
  return (
    <CommandPalette
      items={THEME_NAMES.map((theme) => ({
        id: theme,
        label: theme,
        detail: theme === DEFAULT_THEME_NAME ? t("Default") : "",
        current: theme === name,
      }))}
      initialId={name}
      height={height}
      active={active}
      placeholder={t("Search")}
      footer={`Tab  ${modeLabel}${mode === "auto" ? ` (${t(resolved)})` : ""}`}
      onHighlight={(id) => preview(isThemeName(id) ? id : null)}
      onChoose={(id) => {
        if (isThemeName(id)) save(id);
        onClose();
      }}
      onClose={() => {
        preview(null);
        onClose();
      }}
    />
  );
}
