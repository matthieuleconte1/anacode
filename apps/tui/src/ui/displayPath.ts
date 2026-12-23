import { inlineTerminalText } from "./textLayout.ts";

/** A folder the way a shell prompt shows it. The home folder may be another machine's. */
export function displayPath(path: string) {
  return inlineTerminalText(path).replace(/^(?:\/Users|\/home)\/[^/]+(?=\/|$)/u, "~");
}

/** Keeps the end of a path, which is the part that tells folders apart. */
export function truncateStart(text: string, width: number, unicode = true) {
  if (text.length <= width) return text;
  const mark = unicode ? "…" : "...";
  return width <= mark.length
    ? text.slice(-Math.max(0, width))
    : mark + text.slice(mark.length - width);
}
