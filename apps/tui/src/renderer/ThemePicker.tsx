import { useEffect } from "react";
import { useKeyLayer } from "../ui/keymap.ts";
import { DEFAULT_THEME_NAME, isThemeName, THEME_MODES, THEME_NAMES } from "../ui/theme.ts";
import { CommandPalette } from "./CommandPalette.tsx";
import { useThemeControl } from "./ThemeRoot.tsx";
import { t } from "../ui/language.ts";

/** The row that is not a theme. */
const BACKGROUND = "background";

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
  const { name, mode, resolved, preview, save, saveMode, clear, saveClear } = useThemeControl();
  useEffect(() => () => preview(null), [preview]);
  useKeyLayer("theme", {
    active,
    bindings: {
      "theme.mode": () => {
        const index = THEME_MODES.findIndex((choice) => choice.id === mode);
        saveMode(THEME_MODES[(index + 1) % THEME_MODES.length]!.id);
      },
      "theme.background": () => saveClear(!clear),
    },
  });
  const modeLabel = t(THEME_MODES.find((choice) => choice.id === mode)!.label);
  return (
    <CommandPalette
      items={[
        {
          id: BACKGROUND,
          label: t("Transparent background"),
          detail: clear ? t("On") : t("Off"),
          shortcut: "⇧Tab",
        },
        ...THEME_NAMES.map((theme) => ({
          id: theme,
          label: theme,
          detail: theme === DEFAULT_THEME_NAME ? t("Default") : "",
          current: theme === name,
        })),
      ]}
      initialId={name}
      height={height}
      active={active}
      placeholder={t("Search")}
      footer={`Tab  ${modeLabel}${mode === "auto" ? ` (${t(resolved)})` : ""}   ⇧Tab  ${clear ? t("Transparent") : t("Solid")}`}
      onHighlight={(id) => preview(isThemeName(id) ? id : null)}
      onChoose={(id) => {
        if (id === BACKGROUND) {
          saveClear(!clear);
          return;
        }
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
