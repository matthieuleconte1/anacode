import type { ConversationLine } from "../../ui/conversationLines.ts";
import { useKeyLayer } from "../../ui/keymap.ts";
import { Stack, Text } from "../../ui/primitives.tsx";
import { isClear } from "../../ui/color.ts";
import { useUi } from "../../ui/context.tsx";
import { inlineTerminalText } from "../../ui/textLayout.ts";
import type { TranscriptImage } from "../../features/chat/transcriptImages.ts";
import type { LoadedImages } from "./useTranscriptImages.ts";
import { t } from "../../ui/language.ts";

/**
 * Pictures drawn over the blank lines the transcript keeps for them, so scrolling, search, and
 * selection go on counting plain lines. The engine picks the protocol: Kitty's in Ghostty, kitty, and
 * WezTerm, Sixel where that is what the terminal has, and colored half blocks everywhere else.
 */
export function TranscriptImages({
  lines,
  loaded,
  onOpen,
}: {
  /** The lines on screen. */
  readonly lines: readonly ConversationLine[];
  readonly loaded: LoadedImages;
  readonly onOpen: (image: TranscriptImage) => void;
}) {
  const shown = lines.flatMap((line, index) => {
    const { image } = line;
    if (!image || (index > 0 && image.row > 0)) return [];
    return [{ line, image, top: index - image.row }];
  });
  return shown.map(({ line, image, top }) => {
    const picture = loaded.get(image.of.key);
    return (
      <Stack
        key={`${line.id}:${line.line - image.row}`}
        position="absolute"
        top={top}
        left={line.indent ?? 0}
        width={image.columns}
        height={image.rows}
        // Lines that scroll into view are added after this and would otherwise draw over it.
        zIndex={1}
        onMouseDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          onOpen(image.of);
        }}
      >
        {picture ? <image source={picture} fit="fill" width="100%" height="100%" /> : null}
      </Stack>
    );
  });
}

/** One picture as large as the conversation allows. */
export function ImageViewer({
  images,
  current,
  loaded,
  failed,
  width,
  height,
  onChange,
  onClose,
}: {
  readonly images: readonly TranscriptImage[];
  readonly current: TranscriptImage;
  readonly loaded: LoadedImages;
  readonly failed: boolean;
  readonly width: number;
  readonly height: number;
  readonly onChange: (image: TranscriptImage) => void;
  readonly onClose: () => void;
}) {
  const { theme, capabilities } = useUi();
  const index = images.findIndex((image) => image.key === current.key);
  const step = (offset: number) => {
    const next = images[(index + offset + images.length) % images.length];
    if (next) onChange(next);
  };
  useKeyLayer("imageView", {
    modal: true,
    bindings: {
      "imageView.close": onClose,
      "imageView.previous": { enabled: images.length > 1, run: () => step(-1) },
      "imageView.next": { enabled: images.length > 1, run: () => step(1) },
    },
  });
  const picture = loaded.get(current.key);
  return (
    <Stack
      id="image-viewer"
      position="absolute"
      top={0}
      left={0}
      width={width}
      height={height}
      zIndex={60}
      flexDirection="column"
      {...(capabilities.color
        ? { backgroundColor: isClear(theme.background) ? theme.panel : theme.background }
        : {})}
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <Stack height={Math.max(1, height - 2)} width="100%">
        {picture ? (
          <image source={picture} fit="fit" width="100%" height="100%" />
        ) : (
          <Text tone="muted">
            {failed ? t("This image could not be loaded.") : t("Loading image...")}
          </Text>
        )}
      </Stack>
      <Stack height={1} flexShrink={0} />
      <Text height={1} flexShrink={0} tone="muted" wrapMode="none" truncate selectable={false}>
        {[
          inlineTerminalText(current.name),
          images.length > 1 ? `${index + 1}/${images.length}  ←→` : "",
          t("esc close"),
        ]
          .filter(Boolean)
          .join("  ·  ")}
      </Text>
    </Stack>
  );
}
