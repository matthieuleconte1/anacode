import { RegistryContext } from "@effect/atom-react";
import { NativeImage } from "@opentui/core";
import type { ThreadId } from "@t3tools/contracts";
import { useContext, useEffect, useState } from "react";
import type { TuiClient } from "../../connection/clientRuntime.ts";
import type { ImageSize, TranscriptImage } from "../../features/chat/transcriptImages.ts";

const CONCURRENCY = 3;
/** Decoded pictures are large, so only the ones around the reader stay in memory. */
const KEEP_LOADED = 12;
/** More pixels than a terminal can show would only cost memory and time to send. */
const MAX_PIXELS = 1_600;

export type ImageSizes = ReadonlyMap<string, ImageSize | null>;
export type LoadedImages = ReadonlyMap<string, NativeImage>;

/** Decodes, and shrinks what is larger than any terminal can show. */
export function decodeImage(bytes: Uint8Array) {
  const image = NativeImage.decode(bytes);
  const scale = MAX_PIXELS / Math.max(image.width, image.height);
  if (scale >= 1) return image;
  try {
    return image.resize({
      width: Math.max(1, Math.round(image.width * scale)),
      height: Math.max(1, Math.round(image.height * scale)),
    });
  } finally {
    image.dispose();
  }
}

/** Lives as long as the conversation is open, outside React, because pictures must be freed by hand. */
function createImageStore(publish: (sizes: ImageSizes, loaded: LoadedImages) => void) {
  const sizes = new Map<string, ImageSize | null>();
  const loaded = new Map<string, NativeImage>();
  const pending = new Set<string>();
  let wanted: readonly TranscriptImage[] = [];
  let closed = false;
  const pump = (load: (image: TranscriptImage) => Promise<Uint8Array>) => {
    for (const image of wanted) {
      if (pending.size >= CONCURRENCY) return;
      const { key } = image;
      // A picture that failed once keeps its name and path instead of being retried on every scroll.
      if (pending.has(key) || loaded.has(key) || sizes.get(key) === null) continue;
      pending.add(key);
      void load(image)
        .then(decodeImage)
        .catch(() => null)
        .then((picture) => {
          pending.delete(key);
          if (closed) {
            picture?.dispose();
            return;
          }
          if (picture) loaded.set(key, picture);
          sizes.set(key, picture && { width: picture.width, height: picture.height });
          const needed = new Set(wanted.map((item) => item.key));
          for (const [other, old] of loaded) {
            if (loaded.size <= KEEP_LOADED) break;
            if (needed.has(other)) continue;
            loaded.delete(other);
            old.dispose();
          }
          publish(new Map(sizes), new Map(loaded));
          pump(load);
        });
    }
  };
  return {
    open: () => {
      closed = false;
    },
    want: (
      images: readonly TranscriptImage[],
      load: (image: TranscriptImage) => Promise<Uint8Array>,
    ) => {
      wanted = images;
      pump(load);
    },
    close: () => {
      closed = true;
      for (const picture of loaded.values()) picture.dispose();
      loaded.clear();
    },
  };
}

const NO_SIZES: ImageSizes = new Map();
const NO_IMAGES: LoadedImages = new Map();

/** Loads the pictures that are on screen or about to be. */
export function useTranscriptImages(client: TuiClient, threadId: ThreadId) {
  const registry = useContext(RegistryContext);
  const [state, setState] = useState({ sizes: NO_SIZES, loaded: NO_IMAGES });
  const [store] = useState(() => createImageStore((sizes, loaded) => setState({ sizes, loaded })));
  useEffect(() => {
    store.open();
    return store.close;
  }, [store]);
  const load = client.loadImage;
  return {
    ...state,
    request: (images: readonly TranscriptImage[]) => {
      if (load) store.want(images, (image) => load(registry, threadId, image));
    },
  };
}
