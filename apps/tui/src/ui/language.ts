import { FRENCH } from "./french.ts";

export const LANGUAGES = [
  { id: "en", name: "English" },
  { id: "fr", name: "Français" },
] as const;
export type Language = (typeof LANGUAGES)[number]["id"];

export const isLanguage = (value: string | undefined): value is Language =>
  LANGUAGES.some(({ id }) => id === value);

let current: Language = "en";
export const language = (): Language => current;
/** Every screen must be drawn again after this. `ThemeRoot` does that when the reader chooses. */
export function setLanguage(next: Language) {
  current = next;
}

/** For dates and times. English follows the computer, which knows 24 hours from am and pm. */
export const dateLocale = () => (current === "en" ? undefined : current);

/** The language of a locale such as `fr-FR` or `fr_FR.UTF-8`. English stands in for the rest. */
export function languageOf(locale: string): Language {
  const id = locale.slice(0, 2).toLowerCase();
  return isLanguage(id) ? id : "en";
}

/**
 * The app's own words in the reader's language. The English text is the key, and `{0}` stands for
 * the first value of a template, so t`Exit ${name}?` looks up "Exit {0}?". It is only for words the
 * app writes: never for messages, titles, paths, or anything an agent will read.
 */
export function t(text: string | TemplateStringsArray, ...values: readonly unknown[]): string {
  const key =
    typeof text === "string"
      ? text
      : text.reduce((sentence, part, index) => `${sentence}{${index - 1}}${part}`);
  const said = current === "fr" ? (FRENCH.get(key) ?? key) : key;
  return typeof text === "string"
    ? said
    : said.replaceAll(/\{(\d+)\}/gu, (_, index: string) => String(values[Number(index)]));
}
