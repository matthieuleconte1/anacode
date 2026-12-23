import * as NodePath from "node:path";
import type { ThemeToken } from "../../ui/theme.ts";
import { t } from "../../ui/language.ts";

/** A file an answer produced, as its card names it. */
export interface AnswerFile {
  readonly path: string;
  readonly name: string;
  /** "Document", with the extension as its badge. */
  readonly kind: string;
  readonly badge: string;
  readonly tone: ThemeToken;
}

const KINDS: ReadonlyArray<readonly [kind: string, tone: ThemeToken, extensions: string]> = [
  ["Document", "danger", "pdf"],
  ["Document", "accent", "doc docx odt rtf txt md pages"],
  ["Spreadsheet", "success", "xls xlsx csv tsv ods numbers"],
  ["Presentation", "warning", "ppt pptx odp key"],
  ["Image", "highlight", "png jpg jpeg gif webp svg heic tiff bmp"],
  ["Audio", "secondary", "mp3 wav m4a flac ogg aac"],
  ["Video", "secondary", "mp4 mov mkv webm avi"],
  ["Web page", "info", "html htm"],
  ["Archive", "muted", "zip tar gz 7z rar"],
  ["Calendar", "warning", "ics"],
];

const extensionOf = (path: string) => NodePath.extname(path).slice(1).toLowerCase();
const kindOf = (path: string) =>
  KINDS.find(([, , extensions]) => extensions.split(" ").includes(extensionOf(path)));

/** Whether a click may open the file itself. Anything else could be a program, so it is only shown. */
export const isDocument = (path: string) => kindOf(path) !== undefined;

function describe(path: string): AnswerFile {
  const [kind, tone] = kindOf(path) ?? ["File", "muted" as const];
  const extension = extensionOf(path);
  const words = NodePath.basename(path, NodePath.extname(path)).replace(/[-_]+/gu, " ").trim();
  return {
    path,
    name: words ? words.charAt(0).toUpperCase() + words.slice(1) : NodePath.basename(path),
    kind: t(kind),
    badge: extension.slice(0, 4).toUpperCase() || t("FILE"),
    tone,
  };
}

const MAX_CARDS = 4;

/**
 * The files worth a card under an answer: the ones it names, or else every one it wrote. A script
 * that was only a means to an end is not named, so it gets none.
 */
export function answerFiles({
  answer,
  written,
  cwd,
  exists,
}: {
  readonly answer: string;
  /** Files the turn's own tool calls changed. */
  readonly written: readonly string[];
  readonly cwd: string | null | undefined;
  /** Absent when the files are on another computer. */
  readonly exists?: ((path: string) => boolean) | undefined;
}): readonly AnswerFile[] {
  const resolve = (path: string) =>
    NodePath.isAbsolute(path) ? NodePath.normalize(path) : cwd ? NodePath.join(cwd, path) : null;
  const mine = [...new Set(written.flatMap((path) => resolve(path) ?? []))];
  const linked = [...answer.matchAll(/\]\(<?(?:file:\/\/)?([^)>\n]+?)>?\)|`([^`\n]+)`/gu)].flatMap(
    (match) => {
      const text = (match[1] ?? match[2]!).trim();
      if (/^[a-z][a-z0-9+.-]*:/iu.test(text) || !/\.\w{1,5}$/u.test(text)) return [];
      let path = text;
      try {
        path = match[1] ? decodeURI(text) : text;
      } catch {
        // A stray % is part of the name.
      }
      const known = mine.find((file) => NodePath.basename(file) === NodePath.basename(path));
      const target = known ?? resolve(path);
      // A name in passing is not a file until one is there.
      return target && (known || exists?.(target)) ? [target] : [];
    },
  );
  const named = mine.filter((file) => answer.includes(NodePath.basename(file)));
  const chosen = [...new Set([...linked, ...named])];
  return (chosen.length > 0 ? chosen : mine)
    .filter((path) => exists?.(path) ?? true)
    .slice(0, MAX_CARDS)
    .map(describe);
}
