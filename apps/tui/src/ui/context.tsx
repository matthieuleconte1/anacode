import { createContext, useContext, useMemo, type ReactNode } from "react";

import { richTerminalCapabilities, type TerminalCapabilities } from "./capabilities.ts";
import { DEFAULT_CURSOR, type CursorChoice } from "./cursor.ts";
import type { Face } from "./face.ts";
import type { Language } from "./language.ts";
import { defaultTheme, resolveThemeColor, type SemanticTheme, type ThemeToken } from "./theme.ts";

interface UiContextValue {
  /** What `t` speaks. Being here redraws everything when it changes. */
  readonly language: Language;
  /** Which side of the app is showing. */
  readonly face: Face;
  readonly cursor: CursorChoice;
  readonly capabilities: TerminalCapabilities;
  readonly theme: SemanticTheme;
}

const defaultUiContext: UiContextValue = Object.freeze({
  language: "en",
  face: "anacode",
  cursor: DEFAULT_CURSOR,
  capabilities: richTerminalCapabilities,
  theme: defaultTheme,
});

const UiContext = createContext(defaultUiContext);

export interface UiProviderProps {
  readonly capabilities?: TerminalCapabilities;
  readonly children?: ReactNode;
  readonly cursor?: CursorChoice;
  readonly face?: Face;
  readonly language?: Language;
  readonly theme?: SemanticTheme;
}

export function UiProvider({
  capabilities,
  children,
  cursor,
  face,
  language,
  theme,
}: UiProviderProps) {
  const value = useMemo(
    () => ({
      language: language ?? defaultUiContext.language,
      face: face ?? defaultUiContext.face,
      cursor: cursor ?? defaultUiContext.cursor,
      capabilities: capabilities ?? defaultUiContext.capabilities,
      theme: theme ?? defaultUiContext.theme,
    }),
    [capabilities, cursor, face, language, theme],
  );

  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUi() {
  return useContext(UiContext);
}

export function useThemeColor(token: ThemeToken) {
  const { capabilities, theme } = useUi();
  return resolveThemeColor(theme, token, capabilities);
}
