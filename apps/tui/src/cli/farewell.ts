import type { ThreadId } from "@t3tools/contracts";
import type { TerminalCapabilities } from "../ui/capabilities.ts";
import { FACES, type Face } from "../ui/face.ts";
import { ATTENNA_LOGO, LOGO_LEFT, LOGO_RIGHT, logoRuns, type LogoRun } from "../ui/logoLines.ts";
import { inlineTerminalText, truncateEnd } from "../ui/textLayout.ts";
import type { SemanticTheme } from "../ui/theme.ts";
import { t } from "../ui/language.ts";

/** The conversation on screen, and the colors it was shown in. */
export interface OpenConversation {
  readonly threadId: ThreadId;
  readonly title: string;
  readonly theme: SemanticTheme;
  readonly face: Face;
}

const sgr = (kind: 38 | 48, color: string) =>
  `\x1b[${kind};2;${[1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)).join(";")}m`;

/** What stays in the terminal after leaving: the logo, and how to come back. */
export function formatFarewell(
  { threadId, title, theme, face }: OpenConversation,
  { color, unicode }: Pick<TerminalCapabilities, "color" | "unicode">,
  columns: number,
): string {
  const paint = (text: string, fg: string, bg?: string) =>
    color ? `${sgr(38, fg)}${bg ? sgr(48, bg) : ""}${text}\x1b[0m` : text;
  // Without color the shadows would be solid blocks, so they stay empty.
  const letters = (line: string, runs: readonly LogoRun[]) =>
    color
      ? runs.map((run) => paint(run.text, run.fg, run.bg)).join("")
      : line.replaceAll("_", " ").replaceAll(/[\^~]/gu, "▀");
  const word = (line: string, tone: string) =>
    letters(line, logoRuns(line, tone, theme.background));
  const logo = !unicode
    ? [`  ${FACES[face].name}`]
    : face === "attenna"
      ? ATTENNA_LOGO.map((line) => `  ${word(line, theme.accent)}`)
      : LOGO_LEFT.map(
          (line, index) => `  ${word(line, theme.muted)} ${word(LOGO_RIGHT[index]!, theme.text)}`,
        );
  const name = truncateEnd(inlineTerminalText(title), Math.max(1, columns - 12), unicode);
  return [
    "",
    ...logo,
    "",
    // The terminal's own text color, which is readable whatever the background.
    `  ${paint(t("Session "), theme.muted)}  ${name}`,
    `  ${paint(t("Continue"), theme.muted)}  ${FACES[face].command} -r ${threadId}`,
    "",
    "",
  ].join("\n");
}
