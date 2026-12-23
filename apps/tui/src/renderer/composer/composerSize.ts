import type { ThreadInteractionState } from "../../features/chat/interactions.ts";
import { COMPOSER_INSET } from "../../ui/layout.ts";
import { wrapTerminalWords } from "../../ui/textLayout.ts";

/** Rows the message box takes besides its text: its top edge, the settings, and the closing line. */
const CHROME_ROWS = 4;

/** The message box grows with its text up to a third of the terminal. */
export function composerSize({
  draft,
  attachments,
  pastes,
  showPastes,
  replies,
  width,
  roomHeight,
  terminalHeight,
}: Pick<ThreadInteractionState, "draft" | "attachments" | "pastes"> & {
  readonly showPastes: boolean;
  readonly replies: boolean;
  readonly width: number;
  readonly roomHeight: number;
  readonly terminalHeight: number;
}) {
  const extraRows = (attachments.length > 0 ? 1 : 0) + (replies ? 1 : 0) + CHROME_ROWS;
  const pastePreviewHeight = pastes.length
    ? showPastes
      ? Math.max(2, Math.min(9, Math.floor(roomHeight / 3)))
      : 1
    : 0;
  const editorHeight = Math.min(
    Math.max(1, wrapTerminalWords(draft, Math.max(1, width - COMPOSER_INSET)).length),
    Math.max(1, Math.floor(terminalHeight * 0.3) - extraRows),
  );
  return {
    editorHeight,
    pastePreviewHeight,
    height: editorHeight + pastePreviewHeight + extraRows,
  };
}
