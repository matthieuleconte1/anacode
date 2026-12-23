import type { ChatAttachment } from "@t3tools/contracts";
import { classifyMarkdownImageSource } from "@t3tools/shared/markdownLinks";

/** A picture the conversation shows, and what to ask the server for to get it. */
export interface TranscriptImage {
  readonly key: string;
  readonly name: string;
  readonly source:
    | { readonly type: "attachment"; readonly attachment: ChatAttachment }
    /** `relative` paths only make sense on the thread's own computer. */
    | { readonly type: "file"; readonly path: string; readonly relative: boolean };
}

export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

/** What the terminal engine can decode. Anything else keeps its name and path. */
const DECODABLE = /\.(?:png|jpe?g|jfif|gif|webp)$/iu;
const DECODABLE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

export function attachmentImage(attachment: ChatAttachment): TranscriptImage | null {
  if (attachment.type !== "image" || !DECODABLE_TYPES.has(attachment.mimeType)) return null;
  return {
    key: `attachment:${attachment.id}`,
    name: attachment.name,
    source: { type: "attachment", attachment },
  };
}

/**
 * The file behind `![alt](path)`. Web addresses are left as links: loading one would tell its server
 * that the message was read, and an agent can be tricked into writing such an address.
 */
export function markdownImage(
  href: string,
  alt: string,
  cwd: string | null | undefined,
): TranscriptImage | null {
  const source = classifyMarkdownImageSource(href, cwd);
  if (source._tag !== "WorkspaceFile" || !DECODABLE.test(source.path)) return null;
  return {
    key: `file:${source.path}`,
    name: alt.trim() || (source.path.split(/[\\/]/u).at(-1) ?? source.path),
    source: { type: "file", path: source.path, relative: source.relative === true },
  };
}

const MAX_COLUMNS = 72;
const MAX_ROWS = 18;
/** Roughly how many image pixels one column holds at natural size. */
const PIXELS_PER_COLUMN = 8;

/** The cells a picture takes. Small ones are not enlarged, and tall ones stay under a screenful. */
export function imageCells(size: ImageSize, available: number, cellAspect: number) {
  const natural = Math.max(2, Math.round(size.width / PIXELS_PER_COLUMN));
  const widest = Math.max(1, Math.min(available, MAX_COLUMNS, natural));
  const rows = (widest * size.height) / size.width / cellAspect;
  if (rows <= MAX_ROWS) return { columns: widest, rows: Math.max(1, Math.round(rows)) };
  return {
    columns: Math.max(1, Math.round((MAX_ROWS * cellAspect * size.width) / size.height)),
    rows: MAX_ROWS,
  };
}
