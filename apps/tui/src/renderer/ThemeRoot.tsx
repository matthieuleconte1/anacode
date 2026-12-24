import { CliRenderEvents } from "@opentui/core";
import { useRenderer } from "@opentui/react";
import * as NodeProcess from "node:process";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { TuiClient } from "../connection/clientRuntime.ts";
import { UiProvider, useUi } from "../ui/context.tsx";
import type { Face } from "../ui/face.ts";
import { language, setLanguage, type Language } from "../ui/language.ts";
import { isLightChoice, type LightChoice } from "./attenna/light.ts";
import { cursorChoice, type CursorChoice } from "../ui/cursor.ts";
import {
  DEFAULT_THEME_NAME,
  resolveAttennaTheme,
  resolveTheme,
  resolveThemeMode,
  type ThemeMode,
  type ThemeName,
  type ThemePreference,
} from "../ui/theme.ts";

interface ThemeControl {
  readonly name: ThemeName;
  readonly mode: ThemePreference;
  readonly resolved: ThemeMode;
  /** Shows a theme without saving it; null returns to the saved one. */
  readonly preview: (name: ThemeName | null) => void;
  readonly save: (name: ThemeName) => void;
  readonly saveMode: (mode: ThemePreference) => void;
  /** Whether the terminal shows behind the theme. */
  readonly clear: boolean;
  readonly saveClear: (clear: boolean) => void;
  readonly cursor: CursorChoice;
  /** Shows a cursor without saving it; null returns to the saved one. */
  readonly previewCursor: (cursor: CursorChoice | null) => void;
  readonly saveCursor: (cursor: CursorChoice) => void;
  readonly language: Language;
  readonly saveLanguage: (language: Language) => void;
  /** The light that answers a new chat in Attenna. */
  readonly light: LightChoice;
  /** How many times one was chosen. Each choice plays it once. */
  readonly lightPlays: number;
  readonly saveLight: (light: LightChoice) => void;
}

const ThemeControlContext = createContext<ThemeControl | null>(null);

export function useThemeControl() {
  const control = useContext(ThemeControlContext);
  if (!control) throw new Error("useThemeControl needs a ThemeRoot");
  return control;
}

/** Owns the active theme. Dark or light follows the terminal background when it can be detected. */
export function ThemeRoot({
  client,
  face = "anacode",
  children,
}: {
  readonly client: TuiClient;
  readonly face?: Face;
  readonly children?: ReactNode;
}) {
  const renderer = useRenderer();
  const { capabilities } = useUi();
  const [name, setName] = useState<ThemeName>(
    () => client.session?.themeName() ?? DEFAULT_THEME_NAME,
  );
  const [mode, setMode] = useState<ThemePreference>(
    () => client.session?.themePreference() ?? "auto",
  );
  const [clear, setClear] = useState(() => client.session?.preference("background") === "clear");
  const [cursor, setCursor] = useState(() => cursorChoice(client.session?.preference("cursor")));
  const [spoken, setSpoken] = useState(language);
  const [{ light, lightPlays }, setLight] = useState<{ light: LightChoice; lightPlays: number }>(
    () => {
      const saved = client.session?.preference("light");
      return { light: isLightChoice(saved) ? saved : "surprise", lightPlays: 0 };
    },
  );
  const [previewingCursor, setPreviewingCursor] = useState<CursorChoice | null>(null);
  const [previewing, setPreviewing] = useState<ThemeName | null>(null);
  const [detected, setDetected] = useState<ThemeMode | null>(renderer.themeMode);
  useEffect(() => {
    const onChange = (next: ThemeMode) => setDetected(next);
    renderer.on(CliRenderEvents.THEME_MODE, onChange);
    void renderer.waitForThemeMode(200).then((next) => {
      if (next) setDetected(next);
    });
    return () => {
      renderer.off(CliRenderEvents.THEME_MODE, onChange);
    };
  }, [renderer]);
  const resolved = resolveThemeMode(mode, detected, NodeProcess.env.COLORFGBG);
  const control = useMemo<ThemeControl>(
    () => ({
      name,
      mode,
      resolved,
      preview: setPreviewing,
      save: (next) => {
        setName(next);
        setPreviewing(null);
        client.session?.saveThemeName(next);
      },
      saveMode: (next) => {
        setMode(next);
        client.session?.saveThemePreference(next);
      },
      clear,
      saveClear: (next) => {
        setClear(next);
        client.session?.savePreference("background", next ? "clear" : "solid");
      },
      cursor,
      previewCursor: setPreviewingCursor,
      saveCursor: (next) => {
        setCursor(next);
        setPreviewingCursor(null);
        client.session?.savePreference("cursor", next.id);
      },
      language: spoken,
      saveLanguage: (next) => {
        setLanguage(next);
        setSpoken(next);
        client.session?.savePreference("language", next);
      },
      light,
      lightPlays,
      saveLight: (next) => {
        setLight((current) => ({ light: next, lightPlays: current.lightPlays + 1 }));
        client.session?.savePreference("light", next);
      },
    }),
    [client, name, mode, resolved, clear, cursor, spoken, light, lightPlays],
  );
  return (
    <ThemeControlContext.Provider value={control}>
      <UiProvider
        cursor={previewingCursor ?? cursor}
        capabilities={capabilities}
        face={face}
        language={spoken}
        theme={
          face === "attenna"
            ? resolveAttennaTheme(resolved)
            : resolveTheme(previewing ?? name, resolved, clear)
        }
      >
        {children}
      </UiProvider>
    </ThemeControlContext.Provider>
  );
}
