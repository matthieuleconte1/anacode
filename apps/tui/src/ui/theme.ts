import type { TerminalCapabilities } from "./capabilities.ts";
import { ATTENNA, ATTENNA_LIGHT, PALETTE_TOKENS, PALETTES } from "./themePalettes.ts";

type PaletteToken = (typeof PALETTE_TOKENS)[number];

/** Every color the interface can use. Palettes give the base tokens; the rest derive from them. */
export type SemanticTheme = { readonly [Token in PaletteToken]: string } & {
  readonly borderFocused: string;
  /** Behind the row under the mouse. */
  readonly hover: string;
  /** Behind keys, inline code, and other raised details. */
  readonly selection: string;
};

export type ThemeToken = keyof SemanticTheme;
export type ThemeMode = "dark" | "light";
/** Which side of a palette to show. `auto` follows the terminal's background. */
export type ThemePreference = ThemeMode | "auto";
export type ThemeName = keyof typeof PALETTES;

export const DEFAULT_THEME_NAME: ThemeName = "hermes";
export const THEME_NAMES = Object.keys(PALETTES) as readonly ThemeName[];

export const isThemeName = (value: unknown): value is ThemeName =>
  typeof value === "string" && Object.hasOwn(PALETTES, value);

/** The background is the first color of a palette. */
const withClearBackground = (palette: string) => palette.replace(" ", "00 ");

const resolved = new Map<string, SemanticTheme>();

/** `clear` lets the terminal show behind the text. The raised surfaces stay solid. */
export const resolveTheme = (name: ThemeName, mode: ThemeMode, clear = false) =>
  clear
    ? themeOf(`${name}:${mode}:clear`, withClearBackground(PALETTES[name][mode]))
    : themeOf(`${name}:${mode}`, PALETTES[name][mode]);

/** Attenna has one look, over whatever the terminal shows. */
export const resolveAttennaTheme = (mode: ThemeMode) =>
  themeOf(`attenna:${mode}`, withClearBackground(ATTENNA[mode]));

export const attennaLight = (theme: SemanticTheme): readonly string[] =>
  ATTENNA_LIGHT[isLightTheme(theme) ? "light" : "dark"];

function themeOf(key: string, source: string): SemanticTheme {
  const known = resolved.get(key);
  if (known) return known;
  const colors = source.split(" ");
  const palette = Object.fromEntries(
    PALETTE_TOKENS.map((token, index) => [token, colors[index]!]),
  ) as { readonly [Token in PaletteToken]: string };
  const theme: SemanticTheme = Object.freeze({
    ...palette,
    borderFocused: palette.accent,
    hover: palette.element,
    selection: palette.element,
  });
  resolved.set(key, theme);
  return theme;
}

/** Whether a palette is meant for a light terminal, read from its text because backgrounds can be clear. */
export function isLightTheme(theme: SemanticTheme) {
  const channel = (at: number) => Number.parseInt(theme.text.slice(at, at + 2), 16);
  return channel(1) * 0.299 + channel(3) * 0.587 + channel(5) * 0.114 < 128;
}

export const darkTheme = resolveTheme(DEFAULT_THEME_NAME, "dark");
export const lightTheme = resolveTheme(DEFAULT_THEME_NAME, "light");
export const defaultTheme = darkTheme;

export const THEME_MODES: ReadonlyArray<{
  readonly id: ThemePreference;
  readonly label: string;
}> = [
  { id: "auto", label: "Match terminal" },
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
];

/** Reads the `fg;bg` hint terminals such as rxvt and Konsole export. Colors 0-6 and 8 are dark. */
export function themeModeFromColorfgbg(value: string | undefined): ThemeMode | null {
  const background = Number(value?.split(";").at(-1));
  if (value === undefined || !Number.isInteger(background)) return null;
  return background === 7 || background >= 9 ? "light" : "dark";
}

export function resolveThemeMode(
  preference: ThemePreference,
  detected: ThemeMode | null,
  colorfgbg: string | undefined,
): ThemeMode {
  if (preference !== "auto") return preference;
  return detected ?? themeModeFromColorfgbg(colorfgbg) ?? "dark";
}

export function resolveThemeColor(
  theme: SemanticTheme,
  token: ThemeToken,
  capabilities: TerminalCapabilities,
) {
  return capabilities.color ? theme[token] : undefined;
}
