import { mix } from "./color.ts";
import { useUi } from "./context.tsx";

/** A thin bar, filled up to `share` of it. Goes inside a `Text`. */
export function Meter({
  share,
  width,
  color,
}: {
  /** From 0 to 1. */
  readonly share: number;
  readonly width: number;
  readonly color: string;
}) {
  const { theme, capabilities } = useUi();
  const filled = Math.max(0, Math.min(width, Math.round(share * width)));
  return (
    <>
      <span {...(capabilities.color ? { fg: color } : {})}>
        {(capabilities.unicode ? "━" : "#").repeat(filled)}
      </span>
      <span {...(capabilities.color ? { fg: mix(theme.panel, theme.text, 0.2) } : {})}>
        {(capabilities.unicode ? "━" : "-").repeat(width - filled)}
      </span>
    </>
  );
}
